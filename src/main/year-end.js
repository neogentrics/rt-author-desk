'use strict';
// A year's money in and out, month by month and by category, for a person's taxes or their accountant. It gives no tax advice:
// it lists what is in the library. Also read-through: how sales of each book in a series compare with the first.
const { COST_CATEGORIES, INCOME_CATEGORIES } = require('../shared/costs');
const { money, toDecimalString } = require('../shared/money');

const label = (list, key) => list.find(([value]) => value === key)?.[1] ?? 'Something else';

// One row for each kind of money in each currency, with the twelve months and the total. `minor` is kept as a whole number of
// the smallest unit until the end, so the total is exactly the months added up.
function yearEnd(library, year) {
  const rows = new Map();
  const stores = new Map(library.list('stores').map((s) => [s.id, s.name]));
  const note = (direction, category, currency, day, minor) => {
    if (!day.startsWith(`${year}-`)) return;
    const id = [direction, category, currency].join('\u0000');
    const row = rows.get(id) ?? { direction, category, currency, months: Array(12).fill(0n) };
    row.months[Number(day.slice(5, 7)) - 1] += minor;
    rows.set(id, row);
  };
  for (const line of library.db.prepare('SELECT period, store_id, currency, royalty FROM sale_lines').all()) {
    note('In', `Store sales: ${stores.get(line.store_id) ?? line.store_id}`, line.currency, line.period, BigInt(line.royalty));
  }
  for (const sale of library.list('direct_sales')) note('In', 'Direct sales', sale.currency, sale.sold_on, BigInt(sale.amount));
  for (const cost of library.list('costs')) {
    if (cost.kind === 'income') note('In', label(INCOME_CATEGORIES, cost.category), cost.currency, cost.spent_on, BigInt(cost.amount));
    else note('Out', label(COST_CATEGORIES, cost.category), cost.currency, cost.spent_on, BigInt(cost.amount));
  }
  for (const move of library.list('copy_moves')) if (move.amount != null) note('Out', 'Author copies', move.currency, move.moved_on, BigInt(move.amount));
  for (const event of library.list('events')) if (event.amount != null) note('Out', 'Events', event.currency, event.held_on, BigInt(event.amount));
  for (const spend of library.list('ad_spend')) note('Out', label(COST_CATEGORIES, 'advertising'), spend.currency, spend.spent_on, BigInt(spend.amount));

  // Two sources can carry one category (a cost typed as an event, and an event's own cost). The map has already joined them.
  return [...rows.values()]
    .sort((a, b) => a.currency.localeCompare(b.currency) || a.direction.localeCompare(b.direction) || a.category.localeCompare(b.category))
    .map((row) => {
      const amount = (minor) => toDecimalString(money(minor, row.currency));
      return { direction: row.direction, category: row.category, currency: row.currency, months: row.months.map(amount), total: amount(row.months.reduce((a, b) => a + b, 0n)) };
    });
}

// A field of a spreadsheet file. Text that a spreadsheet would run as a formula is given a leading quote mark.
const cell = (text, number = false) => {
  let out = String(text);
  if (!number && /^[=+\-@\t\r]/.test(out)) out = `'${out}`;
  return /[",\r\n]/.test(out) ? `"${out.replace(/"/g, '""')}"` : out;
};

function yearEndCsv(library, year) {
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const lines = [['In or out', 'Category', 'Currency', ...months, 'Total'].join(',')];
  for (const row of yearEnd(library, year)) {
    lines.push([cell(row.direction), cell(row.category), cell(row.currency), ...row.months.map((m) => cell(m, true)), cell(row.total, true)].join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

// For each series with two or more numbered books: copies of each sold (stores and direct), and as a share of the first.
function readThrough(library) {
  const sold = new Map();
  const editionBook = new Map(library.list('editions').map((e) => [e.id, e.book_id]));
  const note = (editionId, units) => {
    const book = editionBook.get(editionId);
    if (book) sold.set(book, (sold.get(book) ?? 0) + units);
  };
  // Free copies are not readers who paid to go on, so they are left out.
  for (const line of library.db.prepare('SELECT edition_id, net_units, transaction_type FROM sale_lines').all()) if (!/^free/i.test(line.transaction_type)) note(line.edition_id, line.net_units);
  for (const sale of library.list('direct_sales')) note(sale.edition_id, sale.units);
  const books = library.list('books').filter((b) => b.series_id && b.series_number != null);
  return library.list('series').map((series) => {
    const mine = books.filter((b) => b.series_id === series.id).sort((a, b) => Number(a.series_number) - Number(b.series_number));
    const first = mine.length > 1 ? sold.get(mine[0].id) ?? 0 : 0;
    return {
      id: series.id,
      name: series.name,
      books: first > 0 ? mine.map((b) => ({ title: b.title || 'Untitled', number: b.series_number, units: sold.get(b.id) ?? 0, percent: Math.round(((sold.get(b.id) ?? 0) * 100) / first) })) : [],
    };
  }).filter((series) => series.books.length).sort((a, b) => a.name.localeCompare(b.name));
}

module.exports = { readThrough, yearEnd, yearEndCsv };
