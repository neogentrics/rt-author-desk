'use strict';
// Bringing direct sales in from a file: what each row becomes, and that nothing is counted twice.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Library } = require('../src/main/storage/library');
const { Catalog } = require('../src/main/catalog');
const { BookImporter } = require('../src/main/books-import');
const { SalesImporter, splitProduct } = require('../src/main/sales-import');

const CONTEXT = { today: '2026-12-01', currency: 'USD', locale: 'en-US' };

function shelf(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtad-sales-'));
  const library = new Library(dir).open();
  t.after(() => { library.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const catalog = new Catalog(library);
  const lamp = catalog.saveBook({ title: 'The Glass Lamp', business_status: 'live' });
  const paper = catalog.saveEdition({ book_id: lamp.id, format: 'paperback' });
  const ebook = catalog.saveEdition({ book_id: lamp.id, format: 'ebook' });
  catalog.addIsbn({ number: '9780306406157', editionId: paper.id });
  const tides = catalog.saveBook({ title: 'Paper Tides', business_status: 'live' });
  const only = catalog.saveEdition({ book_id: tides.id, format: 'hardcover' });
  return { library, importer: new SalesImporter(library), paper, ebook, only };
}

const open = (importer, lines, name = 'sales.csv') => importer.open(Buffer.from(lines.join('\n')), name);
const args = (file, more = {}) => ({ id: file.id, mapping: file.guess, options: { amountIs: file.amountIs }, ...more });
const sales = (library) => library.list('direct_sales');

test('a product name is split from the format written after it', () => {
  assert.deepEqual(splitProduct('The Glass Lamp (Signed Paperback)'), { name: 'the glass lamp', format: 'paperback' });
  assert.deepEqual(splitProduct('The Glass Lamp - Hardcover edition'), { name: 'the glass lamp', format: 'hardcover' });
  assert.deepEqual(splitProduct('The Jungle Book (Paperback)'), { name: 'the jungle book', format: 'paperback' });
  assert.deepEqual(splitProduct('Paper Tides'), { name: 'paper tides', format: null });
});

test('columns are guessed, rows are matched, and nothing is saved until accepted', (t) => {
  const { library, importer, paper, ebook, only } = shelf(t);
  const file = open(importer, [
    'Date,Product,Quantity,Total,Payment Method,Order ID',
    '2026-11-02 15:04:11,The Glass Lamp (Paperback),2,$30.00,Visa,A1',
    '11/14/2026 3:22 PM,The Glass Lamp Ebook,1,4.99,PayPal,A2',
    '11/15/26,Paper Tides,1,25,Cash,A3',
    '2026-11-16,A Mug,1,12.00,Cash,A4',
  ]);
  assert.equal(file.amountIs, 'total');
  const plan = importer.plan(args(file), CONTEXT);
  assert.deepEqual(plan.counts, { new: 3, already: 0, unmatched: 1, problem: 0 });
  assert.deepEqual(plan.totals, ['$59.99']);
  assert.equal(plan.products[0].name, 'A Mug');
  assert.equal(sales(library).length, 0);

  importer.accept(args(file), CONTEXT);
  const made = sales(library).sort((a, b) => a.sold_on.localeCompare(b.sold_on));
  assert.deepEqual(made.map((s) => [s.sold_on, s.edition_id, s.units, s.amount, s.paid_by, s.notes]), [
    ['2026-11-02', paper.id, 2, '3000', 'card', 'Order A1'],
    ['2026-11-14', ebook.id, 1, '499', 'online', 'Order A2'],
    ['2026-11-15', only.id, 1, '2500', 'cash', 'Order A3'],
  ]);
});

test('the same file again adds nothing, and two real sales that look alike are both kept', (t) => {
  const { library, importer } = shelf(t);
  const lines = ['Date,Title,Format,Qty,Price', '2026-11-02,The Glass Lamp,Paperback,2,15.00', '2026-11-02,The Glass Lamp,Paperback,2,15.00'];
  const first = open(importer, lines);
  assert.equal(first.amountIs, 'each');
  importer.accept(args(first), CONTEXT);
  assert.deepEqual(sales(library).map((s) => s.amount), ['3000', '3000']);
  const again = open(importer, [...lines, '2026-11-03,The Glass Lamp,Paperback,1,15.00']);
  assert.deepEqual(importer.plan(args(again), CONTEXT).counts, { new: 1, already: 2, unmatched: 0, problem: 0 });
});

test('an ISBN names the edition, and a choice made for a product name is used', (t) => {
  const { library, importer, paper, only } = shelf(t);
  const file = open(importer, ['Date,Item,ISBN,Amount', '2026-11-02,Anything,978-0-306-40615-7,10', '2026-11-03,Tides special,,20']);
  const before = importer.plan(args(file), CONTEXT);
  assert.equal(before.counts.unmatched, 1);
  const key = before.products[0].key;
  importer.accept(args(file, { matches: { [key]: only.id } }), CONTEXT);
  assert.deepEqual(sales(library).map((s) => s.edition_id).sort(), [paper.id, only.id].sort());
});

test('rows that are not sales are left out, each with the reason', (t) => {
  const { importer } = shelf(t);
  const file = open(importer, [
    'Date,Title,Qty,Amount,Currency',
    ',Paper Tides,1,5,',
    '2027-05-01,Paper Tides,1,5,',
    '2026-11-02,Paper Tides,-1,5,',
    '2026-11-02,Paper Tides,1,-5,',
    '2026-11-02,Paper Tides,1,0,',
    '2026-11-02,Paper Tides,1,five,',
    '2026-11-02,Paper Tides,1,5,ZZZ',
    '2026-11-02,Paper Tides,1,£5.50,',
  ]);
  const plan = importer.plan(args(file), CONTEXT);
  assert.equal(plan.counts.problem, 7);
  assert.equal(plan.counts.new, 1);
  assert.deepEqual(plan.totals, ['£5.50']);
  assert.ok(plan.problems.every((p) => p.reason));
});

test('a date that could be read two ways is asked about before anything is saved', (t) => {
  const { library, importer } = shelf(t);
  const file = open(importer, ['Date,Title,Amount', '03/04/2026,Paper Tides,"12,50"']);
  const options = { decimal: ',' };
  assert.deepEqual(importer.plan(args(file, { options }), CONTEXT).ask, { example: '03/04/2026', chosen: null });
  assert.throws(() => importer.accept(args(file, { options }), CONTEXT), /month first or day first/);
  importer.accept(args(file, { options: { ...options, dateOrder: 'day-first' } }), CONTEXT);
  assert.deepEqual([sales(library)[0].sold_on, sales(library)[0].amount], ['2026-04-03', '1250']);
});

test('undo takes back what was brought in, keeps a sale changed since, and stays apart from book imports', (t) => {
  const { library, importer } = shelf(t);
  const file = open(importer, ['Date,Title,Amount', '2026-11-02,Paper Tides,10', '2026-11-03,Paper Tides,11']);
  const done = importer.accept(args(file), CONTEXT);
  const books = new BookImporter(library);
  assert.equal(books.history().length, 0);
  assert.throws(() => books.undo({ id: done.importId }), /isn't in your library/);
  const changed = sales(library)[0];
  library.now = () => new Date(Date.now() + 60_000);
  library.put('direct_sales', { id: changed.id, notes: 'Signed for a friend' });
  assert.deepEqual(importer.undo({ id: done.importId }), { removed: 1, kept: 1 });
  assert.deepEqual(sales(library).map((s) => s.id), [changed.id]);
  assert.throws(() => importer.undo({ id: done.importId }), /already undone/);
  assert.equal(importer.history()[0].status, 'undone');
});
