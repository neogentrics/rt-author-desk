'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApi } = require('../src/main/api');
const { Library } = require('../src/main/storage/library');
const { yearEnd, yearEndCsv } = require('../src/main/year-end');

function start(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-selling-'));
  const library = new Library(dir).open();
  t.after(() => { library.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const { call } = createApi(library, { now: () => new Date(2027, 5, 1), locale: 'en-US' });
  const ok = (name, args) => { const result = call(name, args); assert.ok(result.ok, result.message); return result.value; };
  const book = ok('saveBook', { title: 'One' }).id;
  const paper = ok('saveEdition', { book_id: book, format: 'paperback' }).id;
  const ebook = ok('saveEdition', { book_id: book, format: 'ebook' }).id;
  return { library, ok, call, book, paper, ebook };
}

test('ten copies sold at an event change the stock and the money both', (t) => {
  const { ok, paper } = start(t);
  ok('saveCopies', { kind: 'bought', edition_id: paper, units: 30, amount: '150', currency: 'USD', moved_on: '2027-03-01' });
  ok('saveCopies', { kind: 'given', edition_id: paper, units: 3, amount: '99', currency: 'USD', moved_on: '2027-03-02' });
  const fair = ok('saveEvent', { name: 'Made-up Fair', held_on: '2027-04-10', amount: '40', currency: 'USD' }).id;
  ok('saveSale', { edition_id: paper, units: 10, amount: '120', currency: 'USD', sold_on: '2027-04-10', event_id: fair });

  const view = ok('selling');
  assert.deepEqual([view.stock[0].on_hand, view.stock[0].sold, view.stock[0].given, view.stock[0].each], [17, 10, 3, ['$5.00']]);
  assert.deepEqual([view.events[0].copies, view.events[0].taken], [10, ['$120.00']]);
  assert.equal(view.moves.find((m) => m.kind === 'given').amount, null);

  const { profit } = ok('profit', {});
  assert.deepEqual([profit.totals[0].other, profit.totals[0].costs, profit.totals[0].profit], ['$120.00', '$190.00', '-$70.00']);
  assert.equal(profit.books[0].rows[0].profit, '-$30.00'); // 120 taken, less 150 of copies; the event is the business's
});

test('the year-end summary adds up to its months, and a category that looks like a formula stays text', (t) => {
  const { ok, library, paper, book } = start(t);
  ok('saveSale', { edition_id: paper, units: 1, amount: '10.10', currency: 'USD', sold_on: '2027-01-05' });
  ok('saveSale', { edition_id: paper, units: 1, amount: '20.20', currency: 'USD', sold_on: '2027-02-05' });
  ok('saveCost', { amount: '5', currency: 'USD', spent_on: '2027-02-05', category: 'events', book_id: book });
  ok('saveEvent', { name: 'Fair', held_on: '2027-02-07', amount: '7', currency: 'USD' });
  ok('saveCost', { amount: '9', currency: 'USD', spent_on: '2026-12-31' });
  library.put('sale_lines', { report_id: 'r', fingerprint: 'x', store_id: '=cmd', period: '2027-03', currency: 'USD', royalty: '100' });

  const rows = yearEnd(library, '2027');
  assert.deepEqual(rows.map((r) => [r.direction, r.category, r.total]), [['In', 'Direct sales', '30.30'], ['In', 'Store sales: =cmd', '1.00'], ['Out', 'Events', '12.00']]);
  assert.equal(rows[0].months[0], '10.10');
  const csv = yearEndCsv(library, '2027');
  assert.match(csv, /In,Direct sales,USD,10\.10,20\.20,0\.00/);
  assert.ok(!/(^|,)=cmd/m.test(csv));
});

test('read-through compares each book of a series with the first', (t) => {
  const { ok, library, book, paper } = start(t);
  const series = library.put('series', { name: 'Made-up Saga' }).id;
  const second = ok('saveBook', { title: 'Two' }).id;
  library.put('books', { id: book, series_id: series, series_number: 1 });
  library.put('books', { id: second, series_id: series, series_number: 2 });
  const two = ok('saveEdition', { book_id: second, format: 'ebook' }).id;
  ok('saveSale', { edition_id: paper, units: 8, amount: '80', currency: 'USD' });
  ok('saveSale', { edition_id: two, units: 2, amount: '10', currency: 'USD' });
  const [saga] = ok('profit', {}).readThrough;
  assert.deepEqual(saga.books.map((b) => [b.title, b.units, b.percent]), [['One', 8, 100], ['Two', 2, 25]]);
});

test('entries are checked, and a removed one comes back from the Trash', (t) => {
  const { ok, call, paper, ebook } = start(t);
  assert.match(call('saveCopies', { kind: 'bought', edition_id: ebook, units: 1, amount: '1', currency: 'USD' }).message, /printed edition/);
  assert.match(call('saveSale', { edition_id: paper, units: 0, amount: '1', currency: 'USD' }).message, /How many/);
  assert.match(call('saveSale', { units: 1, amount: '1', currency: 'USD' }).message, /Which book/);
  assert.match(call('saveSale', { edition_id: paper, units: 1 }).message, /How much/);
  const event = ok('saveEvent', { name: 'Fair' }).id;
  const sale = ok('saveSale', { edition_id: paper, units: 2, amount: '9', currency: 'USD', event_id: event }).id;
  const copies = ok('saveCopies', { kind: 'lost', edition_id: paper, units: 1 }).id;
  ok('removeEvent', { id: event });
  ok('removeSale', { id: sale });
  ok('removeCopies', { id: copies });
  const binned = ok('trash');
  assert.deepEqual(binned.map((b) => b.kind).sort(), ['copies', 'event', 'sale']);
  for (const item of binned) ok('restoreTrash', { id: item.id });
  const view = ok('selling');
  assert.deepEqual([view.events.length, view.sales[0].event, view.moves.length], [1, 'Fair', 1]);
});
