'use strict';
// What a book really made: the costs (and money the sales reports don't show) that a person types in, set against what the
// sales reports say each book earned. Money in two currencies is never added together, so everything here is per currency.
const { CatalogError } = require('./catalog');
const { readCost } = require('./cost');
const { COST_CATEGORIES, INCOME_CATEGORIES, SPLITS } = require('../shared/costs');
const { isRealDate } = require('../shared/dates');
const { format, money, toDecimalString } = require('../shared/money');

const label = (list, key) => list.find(([value]) => value === key)?.[1] ?? '';
const categoriesOf = (kind) => (kind === 'income' ? INCOME_CATEGORIES : COST_CATEGORIES);

// Shares a whole number of the smallest unit by weight, so the shares add up to exactly what was shared. What is left over
// after rounding down goes one unit at a time to the largest remainders.
function share(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0n);
  const parts = weights.map((w) => (total * w) / sum);
  let left = total - parts.reduce((a, b) => a + b, 0n);
  const order = weights.map((w, i) => [(total * w) % sum, i]).sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] > b[0] ? -1 : 1));
  for (let k = 0; left > 0n; k += 1, left -= 1n) parts[order[k][1]] += 1n;
  return parts;
}

// The month since which the running total has not been below nothing, or null when it still is, or nothing has been spent.
function brokeEven(entries) {
  const spent = entries.filter((e) => e.type === 'costs' && e.minor > 0n).map((e) => e.month).sort();
  if (!spent.length) return null;
  const months = [...new Set(entries.map((e) => e.month))].sort();
  let running = 0n;
  let last = -1;
  months.forEach((month, i) => {
    for (const e of entries) if (e.month === month) running += e.type === 'costs' ? -e.minor : e.minor;
    if (running < 0n) last = i;
  });
  if (last === months.length - 1) return null;
  return last === -1 ? spent[0] : months[last + 1];
}

class Costs {
  constructor(library) {
    this.library = library;
  }

  save(fields, { today } = {}) {
    const existing = fields.id === undefined ? null : this.library.get('costs', fields.id);
    if (fields.id !== undefined && !existing) throw new CatalogError("That isn't in your list of costs.");
    const record = existing ? { id: existing.id } : {};
    const kind = existing?.kind ?? (fields.kind === 'income' ? 'income' : 'cost');
    if (!existing) record.kind = kind;
    if (!existing || 'category' in fields) {
      const value = fields.category || (kind === 'income' ? 'other-income' : 'other');
      if (!categoriesOf(kind).some(([known]) => known === value)) throw new CatalogError(`"${value}" is not a kind of ${kind === 'income' ? 'money received' : 'cost'}.`);
      record.category = value;
    }
    if (!existing || 'spent_on' in fields) {
      const day = fields.spent_on || today;
      if (!isRealDate(day)) throw new CatalogError(`"${day ?? ''}" is not a real date. Write it as year-month-day, such as 2027-03-14.`);
      record.spent_on = day;
    }
    if ('description' in fields) record.description = String(fields.description ?? '').trim();
    if (!existing || 'amount' in fields || 'currency' in fields) {
      const read = readCost(fields, existing && { cost: existing.amount, currency: existing.currency });
      if (read.cost === null || read.cost === '0') throw new CatalogError('How much was it? Write an amount above zero, such as 12.99.');
      Object.assign(record, { amount: read.cost, currency: read.currency });
    }
    if ('book_id' in fields || 'series_id' in fields) {
      const book = fields.book_id || null;
      const series = book ? null : fields.series_id || null;
      if (book && !this.library.get('books', book)) throw new CatalogError("That book isn't in your library.");
      if (series && !this.library.get('series', series)) throw new CatalogError("That series isn't in your library.");
      Object.assign(record, { book_id: book, series_id: series });
    }
    return this.library.put('costs', record);
  }

  // Everything typed in, newest first.
  list({ locale } = {}) {
    const books = new Map(this.library.list('books').map((b) => [b.id, b.title || 'Untitled']));
    const series = new Map(this.library.list('series').map((s) => [s.id, s.name]));
    return this.library.list('costs').map((cost) => {
      const amount = money(BigInt(cost.amount), cost.currency);
      let forWhat = 'The whole business';
      if (cost.book_id) forWhat = books.get(cost.book_id) ?? 'A book no longer in your catalog';
      else if (cost.series_id) forWhat = series.has(cost.series_id) ? `The series ${series.get(cost.series_id)}` : 'A series no longer in your catalog';
      return {
        ...cost,
        amount_typed: toDecimalString(amount),
        amount_shown: format(amount, locale),
        category_label: label(categoriesOf(cost.kind), cost.category),
        for_label: forWhat,
        receipt_name: cost.receipt ? cost.receipt.split(/[\\/]/).pop() : '',
      };
    }).sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at));
  }

  // Profit for the business, each book and each series, for one year or for all time.
  profit({ year = null, split = 'none', locale } = {}) {
    if (year !== null && !/^\d{4}$/.test(year)) throw new CatalogError('Choose a year, or all of them.');
    if (!SPLITS.some(([key]) => key === split)) throw new CatalogError('Choose how shared costs are split.');
    const db = this.library.db;
    const books = new Map(this.library.list('books').map((b) => [b.id, b]));
    const series = new Map(this.library.list('series').map((s) => [s.id, s.name]));
    const editionBook = new Map(this.library.list('editions').map((e) => [e.id, e.book_id]));
    const wanted = (month) => year === null || month.startsWith(`${year}-`);
    const seriesOf = (book) => {
      const id = books.get(book)?.series_id;
      return id && series.has(id) ? id : null;
    };
    const years = new Set();

    const entries = [];
    for (const line of db.prepare('SELECT period, currency, royalty, edition_id FROM sale_lines').all()) {
      years.add(line.period.slice(0, 4));
      if (!wanted(line.period)) continue;
      const found = editionBook.get(line.edition_id);
      const book = books.has(found) ? found : null;
      entries.push({ book, series: book && seriesOf(book), currency: line.currency, month: line.period.slice(0, 7), type: 'earned', minor: BigInt(line.royalty) });
    }
    const earnedBy = (book, currency) => entries.reduce((sum, e) => (e.type === 'earned' && e.book === book && e.currency === currency ? sum + e.minor : sum), 0n);

    // What isn't for one book is shared out, or kept apart, after all the earnings are known. Direct sales, copies bought, events
    // and campaign spending carry their own money, and are counted with what was typed in here.
    const bookOf = (edition) => (books.has(editionBook.get(edition)) ? editionBook.get(edition) : 'gone');
    const campaigns = new Map(this.library.list('campaigns').map((c) => [c.id, c]));
    const promoted = (id) => (id && !books.has(id) ? 'gone' : id);
    const typed = [
      ...this.library.list('costs'),
      ...this.library.list('direct_sales').map((s) => ({ kind: 'income', spent_on: s.sold_on, amount: s.amount, currency: s.currency, book_id: bookOf(s.edition_id) })),
      ...this.library.list('copy_moves').filter((m) => m.amount != null).map((m) => ({ kind: 'cost', spent_on: m.moved_on, amount: m.amount, currency: m.currency, book_id: bookOf(m.edition_id) })),
      ...this.library.list('events').filter((e) => e.amount != null).map((e) => ({ kind: 'cost', spent_on: e.held_on, amount: e.amount, currency: e.currency })),
      ...this.library.list('ad_spend').map((s) => ({ kind: 'cost', spent_on: s.spent_on, amount: s.amount, currency: s.currency, book_id: promoted(campaigns.get(s.campaign_id)?.book_id) })),
    ];
    const whole = [];
    for (const cost of typed) {
      years.add(cost.spent_on.slice(0, 4));
      if (!wanted(cost.spent_on)) continue;
      const one = { currency: cost.currency, month: cost.spent_on.slice(0, 7), type: cost.kind === 'income' ? 'other' : 'costs', minor: BigInt(cost.amount) };
      whole.push(one);
      if (cost.book_id) {
        const book = books.has(cost.book_id) ? cost.book_id : null;
        entries.push({ ...one, book, series: book && seriesOf(book) });
        continue;
      }
      const inSeries = cost.series_id && series.has(cost.series_id) ? cost.series_id : null;
      let targets = [];
      if (!cost.series_id) targets = [...books.keys()];
      else if (inSeries) targets = [...books.keys()].filter((id) => books.get(id).series_id === inSeries);
      let weights = [];
      if (split === 'equal') weights = targets.map(() => 1n);
      else if (split === 'earnings') weights = targets.map((id) => { const e = earnedBy(id, one.currency); return e > 0n ? e : 0n; });
      if (!weights.some((w) => w > 0n)) {
        entries.push({ ...one, book: null, series: inSeries, shared: true });
        continue;
      }
      share(one.minor, weights).forEach((minor, i) => {
        if (minor > 0n) entries.push({ ...one, minor, book: targets[i], series: seriesOf(targets[i]), shared: true });
      });
    }

    const figures = (list, sales) => {
      const currencies = [...new Set(list.map((e) => e.currency))].sort();
      return currencies.map((currency) => {
        const mine = list.filter((e) => e.currency === currency);
        const sum = (type) => mine.reduce((a, e) => (e.type === type ? a + e.minor : a), 0n);
        const earned = sum('earned');
        const other = sum('other');
        const costs = sum('costs');
        const shown = (minor) => format(money(minor, currency), locale);
        const profit = earned + other - costs;
        return {
          currency, earned: shown(earned), other: shown(other), costs: shown(costs), profit: shown(profit),
          profit_minor: profit.toString(), loss: profit < 0n,
          broke_even: sales && year === null ? brokeEven(mine) : null,
        };
      });
    };
    // The business as a whole is added up from what was typed, not from the shares, so nothing is counted twice or lost.
    const totals = figures([...entries.filter((e) => e.type === 'earned'), ...whole], false);
    const named = (map, key, name) => [...map].map(([id, value]) => ({ id, title: name(value), rows: figures(entries.filter((e) => e[key] === id), true) }))
      .filter((item) => item.rows.length).sort((a, b) => a.title.localeCompare(b.title));
    return {
      year, split,
      years: [...years].sort().reverse(),
      totals,
      books: named(books, 'book', (b) => b.title || 'Untitled'),
      series: named(series, 'series', (name) => name),
      loose: figures(entries.filter((e) => e.book === null), false),
    };
  }
}

module.exports = { Costs, brokeEven, share };
