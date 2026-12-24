'use strict';
// Selling in person and from your own site: events, the sales made there or anywhere else the stores don't see, and the stock of
// printed copies. Each carries its own money, which Costs and profit counts, so nothing has to be typed twice.
const { CatalogError, Catalog } = require('./catalog');
const { readCost } = require('./cost');
const { COPY_KINDS, PAID_BY } = require('../shared/selling');
const { isRealDate } = require('../shared/dates');
const { add, format, money, toDecimalString, zero } = require('../shared/money');

const PRINT = ['paperback', 'hardcover'];
const label = (list, key) => list.find(([value]) => value === key)?.[1] ?? '';

class Selling {
  constructor(library) {
    this.library = library;
  }

  saveEvent(fields, { today } = {}) {
    const { record, existing } = this.#start('events', fields, "That event isn't in your list.");
    if (!existing || 'name' in fields) {
      record.name = String(fields.name ?? '').trim();
      if (!record.name) throw new CatalogError('An event needs a name, such as the library or the fair.');
    }
    this.#date(record, fields, existing, 'held_on', today);
    for (const key of ['place', 'notes']) if (key in fields) record[key] = String(fields[key] ?? '').trim();
    if ('amount' in fields || 'currency' in fields) this.#money(record, fields, existing, { needed: false });
    return this.library.put('events', record);
  }

  saveSale(fields, { today } = {}) {
    const { record, existing } = this.#start('direct_sales', fields, "That sale isn't in your list.");
    this.#date(record, fields, existing, 'sold_on', today);
    this.#edition(record, fields, existing);
    this.#units(record, fields, existing);
    if (!existing || 'amount' in fields || 'currency' in fields) this.#money(record, fields, existing, { needed: true });
    if (!existing || 'paid_by' in fields) {
      const value = fields.paid_by || 'cash';
      if (!PAID_BY.some(([known]) => known === value)) throw new CatalogError(`"${value}" is not a way of paying.`);
      record.paid_by = value;
    }
    if ('event_id' in fields) {
      if (fields.event_id && !this.library.get('events', fields.event_id)) throw new CatalogError("That event isn't in your list.");
      record.event_id = fields.event_id || null;
    }
    if ('notes' in fields) record.notes = String(fields.notes ?? '').trim();
    return this.library.put('direct_sales', record);
  }

  saveCopies(fields, { today } = {}) {
    const { record, existing } = this.#start('copy_moves', fields, "That entry isn't in your list.");
    const kind = fields.kind ?? existing?.kind ?? 'bought';
    if (!COPY_KINDS.some(([known]) => known === kind)) throw new CatalogError(`"${kind}" is not something that happens to copies.`);
    record.kind = kind;
    this.#date(record, fields, existing, 'moved_on', today);
    this.#edition(record, fields, existing);
    const format_ = this.library.get('editions', record.edition_id ?? existing.edition_id).format;
    if (!PRINT.includes(format_)) throw new CatalogError('Only paperbacks and hardcovers are kept as copies. Choose a printed edition.');
    this.#units(record, fields, existing);
    // Only copies bought cost money. The others carry none, whatever was typed.
    if (kind !== 'bought') Object.assign(record, { amount: null, currency: null });
    else if (!existing || 'amount' in fields || 'currency' in fields || existing.kind !== 'bought') this.#money(record, fields, existing, { needed: true });
    if ('notes' in fields) record.notes = String(fields.notes ?? '').trim();
    return this.library.put('copy_moves', record);
  }

  #start(table, fields, missing) {
    const existing = fields.id === undefined ? null : this.library.get(table, fields.id);
    if (fields.id !== undefined && !existing) throw new CatalogError(missing);
    return { existing, record: existing ? { id: existing.id } : {} };
  }

  #date(record, fields, existing, key, today) {
    if (existing && !(key in fields)) return;
    const day = fields[key] || today;
    if (!isRealDate(day)) throw new CatalogError(`"${day ?? ''}" is not a real date. Write it as year-month-day, such as 2027-03-14.`);
    record[key] = day;
  }

  #edition(record, fields, existing) {
    if (existing && !('edition_id' in fields)) return;
    if (!fields.edition_id || !this.library.get('editions', fields.edition_id)) throw new CatalogError('Which book and edition was it? Choose one.');
    record.edition_id = fields.edition_id;
  }

  #units(record, fields, existing) {
    if (existing && !('units' in fields)) return;
    const units = Number(fields.units);
    if (!Number.isInteger(units) || units < 1 || units > 1_000_000) throw new CatalogError('How many copies? Write a whole number, 1 or more.');
    record.units = units;
  }

  // The money on a record, in the columns amount and currency.
  #money(record, fields, existing, { needed }) {
    const read = readCost(fields, existing && { cost: existing.amount, currency: existing.currency });
    if (needed && (read.cost === null || read.cost === '0')) throw new CatalogError('How much money was it? Write an amount above zero, such as 12.99.');
    Object.assign(record, { amount: read.cost, currency: read.currency });
  }

  // Everything on the screen: events with what was taken at each, sales, what happened to copies, and the stock of each edition.
  view({ locale } = {}) {
    const catalog = new Catalog(this.library);
    const editions = new Map(this.library.list('editions').map((e) => [e.id, e]));
    const names = new Map();
    const name = (id) => {
      if (!editions.has(id)) return 'A book no longer in your catalog';
      if (!names.has(id)) names.set(id, catalog.describeEdition(id));
      return names.get(id);
    };
    const shown = (row) => (row.amount == null ? null : format(money(BigInt(row.amount), row.currency), locale));
    const typed = (row) => (row.amount == null ? '' : toDecimalString(money(BigInt(row.amount), row.currency)));
    const newest = (key) => (a, b) => b[key].localeCompare(a[key]) || b.created_at.localeCompare(a.created_at);
    const events = this.library.list('events');
    const eventNames = new Map(events.map((e) => [e.id, e.name]));
    const sales = this.library.list('direct_sales');
    const moves = this.library.list('copy_moves');
    const taken = (list) => {
      const sums = new Map();
      for (const sale of list) sums.set(sale.currency, add(sums.get(sale.currency) ?? zero(sale.currency), money(BigInt(sale.amount), sale.currency)));
      return [...sums.values()].sort((a, b) => a.currency.localeCompare(b.currency)).map((sum) => format(sum, locale));
    };

    // Stock of printed copies: bought, less what was sold in person, given away or lost.
    const stock = new Map();
    const of = (id) => {
      if (!stock.has(id)) stock.set(id, { bought: 0, sold: 0, given: 0, lost: 0, paid: new Map() });
      return stock.get(id);
    };
    for (const move of moves) {
      const item = of(move.edition_id);
      item[move.kind] += move.units;
      if (move.kind !== 'bought') continue;
      const paid = item.paid.get(move.currency) ?? { minor: 0n, units: 0 };
      item.paid.set(move.currency, { minor: paid.minor + BigInt(move.amount), units: paid.units + move.units });
    }
    for (const sale of sales) if (PRINT.includes(editions.get(sale.edition_id)?.format)) of(sale.edition_id).sold += sale.units;

    return {
      events: events.map((event) => {
        const here = sales.filter((sale) => sale.event_id === event.id);
        return { ...event, amount_typed: typed(event), cost_shown: shown(event), taken: taken(here), copies: here.reduce((n, sale) => n + sale.units, 0) };
      }).sort(newest('held_on')),
      sales: sales.map((sale) => ({ ...sale, amount_typed: typed(sale), amount_shown: shown(sale), edition: name(sale.edition_id), event: eventNames.get(sale.event_id) ?? null, paid_by_label: label(PAID_BY, sale.paid_by) })).sort(newest('sold_on')),
      moves: moves.map((move) => ({ ...move, amount_typed: typed(move), amount_shown: shown(move), edition: name(move.edition_id), kind_label: label(COPY_KINDS, move.kind) })).sort(newest('moved_on')),
      stock: [...stock].map(([id, item]) => ({
        edition_id: id,
        edition: name(id),
        bought: item.bought,
        sold: item.sold,
        given: item.given,
        lost: item.lost,
        on_hand: item.bought - item.sold - item.given - item.lost,
        // What one copy cost, on average, rounded to the smallest unit.
        each: [...item.paid].map(([currency, p]) => format(money((p.minor * 2n + BigInt(p.units)) / (BigInt(p.units) * 2n), currency), locale)),
      })).sort((a, b) => a.edition.localeCompare(b.edition)),
      editions: [...editions.keys()].map((id) => ({ id, label: name(id), print: PRINT.includes(editions.get(id).format) })).sort((a, b) => a.label.localeCompare(b.label)),
    };
  }
}

module.exports = { Selling };
