'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Costs, share } = require('../src/main/costs');
const { createApi } = require('../src/main/api');
const { Library } = require('../src/main/storage/library');

function start(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-costs-'));
  const library = new Library(dir).open();
  t.after(() => { library.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const { call } = createApi(library, { now: () => new Date(2027, 5, 1), locale: 'en-US' });
  const ok = (name, args) => { const result = call(name, args); assert.ok(result.ok, result.message); return result.value; };
  const series = library.put('series', { name: 'Made-up Saga' }).id;
  const one = ok('saveBook', { title: 'One' }).id;
  const two = ok('saveBook', { title: 'Two' }).id;
  const three = ok('saveBook', { title: 'Three' }).id;
  library.put('books', { id: one, series_id: series });
  library.put('books', { id: two, series_id: series });
  const editions = Object.fromEntries([one, two, three].map((book) => [book, ok('saveEdition', { book_id: book, format: 'ebook' }).id]));
  let n = 0;
  // A sales line as an accepted report would leave it, in cents.
  const sold = (book, period, royalty, currency = 'USD') => {
    n += 1;
    library.put('sale_lines', { report_id: 'r', fingerprint: `f${n}`, store_id: 'store-kdp', period, currency, royalty: String(royalty), edition_id: book ? editions[book] : null, units_sold: 1, net_units: 1 });
  };
  return { library, ok, call, costs: new Costs(library), sold, series, one, two, three };
}
const row = (profit, list, title, currency = 'USD') => profit[list].find((item) => item.title === title)?.rows.find((r) => r.currency === currency);
const total = (profit, currency = 'USD') => profit.totals.find((t) => t.currency === currency);

test('shares add up to exactly what was shared', () => {
  assert.deepEqual(share(100n, [1n, 1n, 1n]), [34n, 33n, 33n]);
  assert.deepEqual(share(1000n, [1n, 3n]), [250n, 750n]);
  assert.deepEqual(share(5n, [1n, 0n, 1n]), [3n, 0n, 2n]);
});

test('a profit worked out by hand matches: books, a series, the business, and each way of splitting', (t) => {
  const { costs, sold, series, one, two } = start(t);
  sold(one, '2027-01', 3000);
  sold(one, '2027-03', 9000);
  sold(two, '2027-02', 4000);
  sold(null, '2027-02', 500);
  costs.save({ amount: '100', currency: 'USD', spent_on: '2027-01-05', category: 'cover', book_id: one });
  costs.save({ amount: '30', currency: 'USD', spent_on: '2027-02-05', category: 'advertising', series_id: series });
  costs.save({ amount: '10', currency: 'USD', spent_on: '2027-02-05', category: 'software' });
  costs.save({ amount: '20', currency: 'USD', spent_on: '2027-03-05', kind: 'income', category: 'page-reads', book_id: two });

  const apart = costs.profit({ locale: 'en-US' });
  assert.equal(total(apart).profit, '$45.00'); // 165 sales + 20 received - 140 spent
  assert.equal(row(apart, 'books', 'One').profit, '$20.00');
  assert.equal(row(apart, 'books', 'One').broke_even, '2027-03');
  assert.equal(row(apart, 'books', 'Two').profit, '$60.00');
  assert.equal(row(apart, 'series', 'Made-up Saga').profit, '$50.00'); // the two books, less the series' own 30
  assert.equal(apart.loose[0].profit, '-$35.00'); // 5 unmatched, less 30 and 10

  const equal = costs.profit({ split: 'equal', locale: 'en-US' });
  assert.equal(row(equal, 'books', 'One').costs, '$118.34'); // 100 + 15 + 3.34
  assert.equal(row(equal, 'books', 'Two').costs, '$18.33');
  assert.equal(row(equal, 'books', 'Three').costs, '$3.33');
  assert.equal(total(equal).profit, '$45.00');

  const byEarnings = costs.profit({ split: 'earnings', locale: 'en-US' });
  assert.equal(row(byEarnings, 'books', 'One').costs, '$130.00'); // 100 + 30*120/160 + 10*120/160
  assert.equal(row(byEarnings, 'books', 'Two').costs, '$10.00');
  assert.equal(total(byEarnings).profit, '$45.00');
});

test('currencies are kept apart, a year can be chosen, and a book that has not paid for itself says so', (t) => {
  const { costs, sold, one } = start(t);
  sold(one, '2026-12', 1000);
  sold(one, '2027-01', 700, 'GBP');
  costs.save({ amount: '50', currency: 'USD', spent_on: '2027-01-02', book_id: one });
  const all = costs.profit({ locale: 'en-US' });
  assert.deepEqual(all.years, ['2027', '2026']);
  assert.equal(row(all, 'books', 'One', 'USD').profit, '-$40.00');
  assert.equal(row(all, 'books', 'One', 'USD').broke_even, null);
  assert.equal(row(all, 'books', 'One', 'GBP').profit, '£7.00');
  const year = costs.profit({ year: '2026', locale: 'en-US' });
  assert.equal(total(year).profit, '$10.00');
  assert.equal(total(year, 'GBP'), undefined);
});

test('an entry is checked, goes to the Trash and comes back', (t) => {
  const { costs, ok, call, library, one } = start(t);
  assert.throws(() => costs.save({ currency: 'USD' }, { today: '2027-06-01' }), /How much/);
  assert.throws(() => costs.save({ amount: '5' }, { today: '2027-06-01' }), /Which currency/);
  assert.throws(() => costs.save({ amount: '5', currency: 'USD', spent_on: '2027-02-30' }), /not a real date/);
  assert.throws(() => costs.save({ amount: '5', currency: 'USD', category: 'page-reads' }, { today: '2027-06-01' }), /not a kind of cost/);
  const id = ok('saveCost', { amount: '5,50', currency: 'usd', book_id: one, receipt: '/somewhere/else' }).id;
  assert.equal(library.get('costs', id).receipt, '');
  assert.equal(library.get('costs', id).spent_on, '2027-06-01');
  ok('saveCost', { id, description: 'Proof copy' });
  assert.equal(library.get('costs', id).amount, '550');
  ok('removeCost', { id });
  const [binned] = ok('trash');
  assert.equal(binned.kind, 'cost');
  ok('restoreTrash', { id: binned.id });
  assert.equal(ok('profit', {}).costs.length, 1);
  assert.equal(call('profit', { year: 'x' }).ok, false);
});
