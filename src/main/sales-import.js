'use strict';
// Bringing direct sales in from a CSV file, such as an export from a card reader or your own website. The person shows the app which
// column is which, says which book and edition each product name means where the app can't tell, and reads what would happen. A sale
// that is already in the library is left out, so the same file can be brought in twice and nothing is counted twice.
const crypto = require('node:crypto');
const { CatalogError, Catalog } = require('./catalog');
const { Selling } = require('./selling');
const { formatsOf, guessMapping, parseDateText } = require('./books-import');
const { dateOrderOf } = require('./reports/common');
const { readNumber } = require('./reports/mapped');
const { PAID_BY } = require('../shared/selling');
const { CsvError, decodeText, parseCsv } = require('../shared/csv');
const { localDay } = require('../shared/dates');
const { parseIsbn } = require('../shared/isbn');
const { MoneyError, add, format, money, parseTypedMoney, toDecimalString, zero } = require('../shared/money');

class SalesImportError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SalesImportError';
  }
}

const MAX_FILE = 20 * 1024 * 1024;
const MAX_ROWS = 20_000;
const MAX_WAITING = 4;
const SAMPLE_ROWS = 5;
const PREVIEW_ROWS = 40;
const KIND = 'sales-csv';

const FIELDS = [
  { key: 'date', label: 'Date of the sale', required: true, names: ['date', 'sale date', 'date of sale', 'sold on', 'date sold', 'order date', 'transaction date', 'paid at', 'created at'] },
  { key: 'title', label: 'Book or product', names: ['title', 'book title', 'book', 'product', 'product name', 'item', 'item name', 'lineitem name', 'description', 'name'] },
  { key: 'format', label: 'Format', names: ['format', 'edition', 'variant', 'variation', 'option', 'type'] },
  { key: 'isbn', label: 'ISBN', names: ['isbn', 'isbn 13', 'isbn13', 'barcode', 'sku'] },
  { key: 'units', label: 'Copies', names: ['quantity', 'qty', 'copies', 'units', 'number sold', 'lineitem quantity', 'count'] },
  { key: 'amount', label: 'Money taken', required: true, names: ['amount', 'total', 'gross sales', 'gross', 'gross amount', 'total price', 'money taken', 'net total', 'sales', 'revenue', 'price', 'unit price', 'lineitem price'] },
  { key: 'currency', label: 'Currency', names: ['currency', 'currency code'] },
  { key: 'paidBy', label: 'Paid by', names: ['paid by', 'payment method', 'payment type', 'payment', 'method', 'tender'] },
  { key: 'order', label: 'Order or receipt number', names: ['order id', 'order number', 'order', 'transaction id', 'receipt number', 'invoice number', 'invoice', 'receipt'] },
  { key: 'notes', label: 'Notes', names: ['notes', 'note', 'memo', 'comments', 'comment'] },
];
// A heading that names the price of one copy rather than what the whole row came to.
const EACH_HEADINGS = ['price', 'unit price', 'lineitem price', 'price each', 'item price'];

const PAID_WORDS = {
  cash: ['cash'],
  card: ['card', 'credit', 'credit card', 'debit', 'debit card', 'visa', 'mastercard', 'amex', 'american express', 'discover', 'tap', 'chip', 'swipe', 'contactless', 'square'],
  online: ['online', 'web', 'website', 'paypal', 'stripe', 'shopify', 'woocommerce', 'gumroad', 'payhip', 'venmo', 'cash app'],
};
const PAID_LOOKUP = new Map(Object.entries(PAID_WORDS).flatMap(([key, words]) => words.map((word) => [word, key])));
const SYMBOL_CURRENCY = { '£': 'GBP', '€': 'EUR', '¥': 'JPY', '₹': 'INR' };

const normalize = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// "My Book (Signed Paperback)" is the book "My Book" as a paperback. Only words at the end are taken for a format, so a title such
// as "Paper Towns" stays whole.
const FORMAT_ENDINGS = [['large print', 'large print'], ['paperback', 'paperback'], ['softcover', 'paperback'], ['hardcover', 'hardcover'],
  ['hardback', 'hardcover'], ['ebook', 'ebook'], ['e book', 'ebook'], ['epub', 'ebook'], ['audiobook', 'audiobook']];
function splitProduct(text) {
  let name = normalize(text);
  let found = null;
  for (let again = true; again;) {
    again = false;
    for (const [word, kind] of FORMAT_ENDINGS) {
      if (name.endsWith(` ${word}`)) { name = name.slice(0, -word.length - 1); found = kind; again = true; break; }
    }
    // "signed", "copy" and "edition" go only beside a format, and "book" never does: it is in too many titles.
    const trimmed = name.replace(/ (signed|copy|edition)$/, '');
    if (trimmed !== name && (found || FORMAT_ENDINGS.some(([word]) => trimmed.endsWith(` ${word}`)))) { name = trimmed; again = true; }
  }
  return { name, format: found };
}

// A date as a shop writes it: the time of day is dropped, and a two-figure year is taken as this century.
const dateText = (text) => String(text ?? '').trim()
  .replace(/(?:[ T]|,\s*)\s*\d{1,2}:\d{2}.*$/, '')
  .replace(/^(\d{1,2}[/.-]\d{1,2}[/.-])(\d{2})$/, '$120$2');

class SalesImporter {
  constructor(library) {
    this.library = library;
    this.waiting = new Map();
  }

  // Reads the file and says what's in it, with a guess at the columns. Nothing is saved.
  open(buffer, fileName = '') {
    if (!Buffer.isBuffer(buffer)) throw new SalesImportError("That isn't a file the app can read.");
    if (buffer.length > MAX_FILE) throw new SalesImportError('That file is too big to be a list of sales. Export a shorter range of dates.');
    let table;
    try {
      table = parseCsv(decodeText(buffer).text);
    } catch (error) {
      if (error instanceof CsvError) throw new SalesImportError(error.message);
      throw error;
    }
    if (table.length < 2) throw new SalesImportError('That file has no sales in it. The first row should be the column headings, with a sale on each row after it.');
    if (table.length - 1 > MAX_ROWS) throw new SalesImportError(`That file has more than ${MAX_ROWS.toLocaleString('en-US')} rows. Export a shorter range of dates.`);
    const seen = new Map();
    const headers = table[0].map((heading, i) => {
      const name = heading.trim() || `Column ${i + 1}`;
      const count = seen.get(name) ?? 0;
      seen.set(name, count + 1);
      return count ? `${name} (${count + 1})` : name;
    });
    const rows = table.slice(1).map((r) => headers.map((_, i) => String(r[i] ?? '').trim()));
    const id = crypto.randomUUID();
    const name = String(fileName).slice(0, 200);
    this.waiting.set(id, { fileName: name, headers, rows });
    while (this.waiting.size > MAX_WAITING) this.waiting.delete(this.waiting.keys().next().value);
    const guess = guessMapping(headers, FIELDS);
    return {
      id, fileName: name, headers, rowCount: rows.length,
      sample: rows.slice(0, SAMPLE_ROWS).map((r) => r.map((c) => c.slice(0, 120))),
      guess,
      amountIs: guess.amount != null && EACH_HEADINGS.includes(normalize(headers[guess.amount])) ? 'each' : 'total',
      fields: FIELDS.map(({ key, label, required }) => ({ key, label, required: Boolean(required) })),
    };
  }

  // What accepting would do, with the columns and the choices made so far.
  plan(args, context) {
    const { _rows, ...shown } = this.#compute(args, context);
    return shown;
  }

  // Every edition, with what it is called, and the ways of finding one from a row of the file.
  #shelf() {
    const catalog = new Catalog(this.library);
    const editions = this.library.list('editions');
    const books = new Map(this.library.list('books').map((b) => [b.id, b]));
    const byName = new Map();
    for (const book of books.values()) {
      for (const name of new Set([book.title, book.subtitle ? `${book.title} ${book.subtitle}` : null].filter(Boolean).map(normalize))) {
        byName.set(name, [...(byName.get(name) ?? []), book.id]);
      }
    }
    const byBook = new Map();
    for (const edition of editions) byBook.set(edition.book_id, [...(byBook.get(edition.book_id) ?? []), edition]);
    const byIsbn = new Map(this.library.list('isbns').filter((i) => i.edition_id).map((i) => [i.isbn, i.edition_id]));
    const labels = new Map(editions.map((e) => [e.id, catalog.describeEdition(e.id)]));
    return { byName, byBook, byIsbn, labels };
  }

  // The edition a product name means, when there is only one it can be.
  #guessEdition(shelf, product, formatText) {
    const split = splitProduct(product);
    const whole = normalize(product);
    const books = shelf.byName.get(whole) ?? shelf.byName.get(split.name) ?? [];
    if (books.length !== 1) return null;
    const wanted = formatsOf(formatText).formats[0] ?? (shelf.byName.has(whole) ? null : split.format);
    const editions = (shelf.byBook.get(books[0]) ?? []).filter((e) => !wanted || e.format === wanted);
    return editions.length === 1 ? editions[0].id : null;
  }

  #compute({ id, mapping, options = {}, matches = {} } = {}, { today, currency: usual = 'USD', locale } = {}) {
    const file = this.#file(id);
    const columns = this.#columns(file, mapping);
    const cell = (row, key) => (columns[key] == null ? '' : row[columns[key]] ?? '');
    const shelf = this.#shelf();
    const decimal = options.decimal === ',' ? ',' : '.';
    const each = options.amountIs === 'each';
    const fallbackCurrency = String(options.currency ?? usual).trim().toUpperCase() || 'USD';
    const fallbackPaid = PAID_BY.some(([key]) => key === options.paidBy) ? options.paidBy : 'online';
    const order = dateOrderOf(file.rows.map((row) => dateText(cell(row, 'date'))), options.dateOrder,
      { report: 'This file', refuse: (message) => new SalesImportError(message) });

    const products = new Map();
    const rows = file.rows.map((row, at) => {
      const out = { row: at + 2, product: cell(row, 'title') || cell(row, 'isbn'), outcome: 'problem', reason: '' };
      const no = (reason) => ({ ...out, reason });

      const written = dateText(cell(row, 'date'));
      if (!written) return no('No date in this row');
      const date = parseDateText(written, order.order ?? 'month-first');
      if (!date.iso) return no(date.reason ?? `"${written}" isn't a date the app can read`);
      if (today && date.iso > today) return no(`${date.iso} is in the future`);
      out.date = date.iso;

      const unitsText = cell(row, 'units');
      const count = unitsText ? readNumber(unitsText, decimal) : { text: '1' };
      const units = Number(count.text);
      if (!Number.isInteger(units) || units < 1 || units > 1_000_000) {
        return no(units < 0 ? 'A return, so it was left out. Change the sale it takes back by hand.' : `"${unitsText}" isn't a number of copies`);
      }
      out.units = units;

      const amountText = cell(row, 'amount');
      const read = readNumber(amountText, decimal);
      if (read.empty) return no('No money on this row');
      if (read.problem) return no(`"${amountText}" isn't an amount`);
      if (read.text.startsWith('-')) return no('A refund or a negative amount, so it was left out. Change the sale it refunds by hand.');
      const symbol = [...amountText].find((c) => SYMBOL_CURRENCY[c]);
      const currency = (cell(row, 'currency') || SYMBOL_CURRENCY[symbol] || fallbackCurrency).toUpperCase();
      let sum;
      try {
        sum = parseTypedMoney(read.text, currency);
      } catch (error) {
        if (!(error instanceof MoneyError)) throw error;
        return no(/currency/i.test(error.message) ? `"${currency}" isn't a currency the app knows` : `"${amountText}" isn't an amount in ${currency}`);
      }
      const minor = each ? sum.minor * BigInt(units) : sum.minor;
      if (minor === 0n) return no('No money was taken. Copies given away go under Add copies.');
      out.minor = minor.toString();
      out.currency = currency;

      // Which edition it was: the ISBN settles it, then the choice made here, then the name.
      const isbn = parseIsbn(cell(row, 'isbn'));
      let editionId = isbn.ok ? shelf.byIsbn.get(isbn.isbn13) ?? null : null;
      if (!editionId) {
        const title = cell(row, 'title') || cell(row, 'isbn');
        const formatText = cell(row, 'format');
        if (!title) return no('No book or product in this row');
        const key = `${normalize(title)}|${normalize(formatText)}`;
        if (!products.has(key)) {
          const guess = this.#guessEdition(shelf, title, formatText);
          const chosen = Object.hasOwn(matches, key) ? matches[key] : guess;
          products.set(key, { key, name: title, format: formatText, rows: 0, editionId: chosen && shelf.labels.has(chosen) ? chosen : '', leftOut: matches[key] === '' });
        }
        const product = products.get(key);
        product.rows += 1;
        editionId = product.editionId || null;
        if (!editionId) return { ...out, outcome: 'unmatched', reason: product.leftOut ? 'Left out, as you chose' : 'Say which edition this is, above' };
      }
      out.editionId = editionId;

      const paidText = normalize(cell(row, 'paidBy'));
      out.paidBy = paidText ? PAID_LOOKUP.get(paidText) ?? 'other' : fallbackPaid;
      out.order = cell(row, 'order').slice(0, 120);
      out.notes = cell(row, 'notes').slice(0, 500);
      out.outcome = 'new';
      return out;
    });

    // Already in the library: the same order number and edition, or else the same day, edition, copies and money. Each sale in the
    // library answers for one row only, so two real sales that look alike are both kept.
    const existing = this.library.list('direct_sales').map((sale) => ({ ...sale, parts: String(sale.notes).split(' · '), used: false }));
    for (const row of rows) {
      if (row.outcome !== 'new') continue;
      const same = existing.find((sale) => !sale.used && sale.edition_id === row.editionId && (row.order
        ? sale.parts.includes(`Order ${row.order}`)
        : sale.sold_on === row.date && sale.units === row.units && sale.amount === row.minor && sale.currency === row.currency));
      if (same) {
        same.used = true;
        row.outcome = 'already';
        row.reason = 'Already in your sales';
      }
    }

    const counts = { new: 0, already: 0, unmatched: 0, problem: 0 };
    const totals = new Map();
    for (const row of rows) {
      counts[row.outcome] += 1;
      if (row.outcome === 'new') totals.set(row.currency, add(totals.get(row.currency) ?? zero(row.currency), money(BigInt(row.minor), row.currency)));
    }
    const shown = (row) => (row.minor ? format(money(BigInt(row.minor), row.currency), locale) : '');
    const view = (row) => ({ row: row.row, product: row.product, date: row.date ?? '', units: row.units ?? null, amount: shown(row), edition: shelf.labels.get(row.editionId) ?? '', outcome: row.outcome, reason: row.reason });
    return {
      id, fileName: file.fileName, rowCount: rows.length, counts,
      totals: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)).map((sum) => format(sum, locale)),
      ask: order.ask ?? null,
      products: [...products.values()].sort((a, b) => Number(Boolean(a.editionId)) - Number(Boolean(b.editionId)) || a.name.localeCompare(b.name)),
      editions: [...shelf.labels].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
      rows: rows.slice(0, PREVIEW_ROWS).map(view),
      more: Math.max(0, rows.length - PREVIEW_ROWS),
      problems: rows.filter((r) => r.outcome === 'problem').slice(0, 20).map(({ row, reason }) => ({ row, reason })),
      _rows: rows,
    };
  }

  // Adds them all, in one step. Anything that goes wrong leaves the library as it was.
  accept(args, context) {
    const planned = this.#compute(args, context);
    if (planned.ask && !planned.ask.chosen) throw new SalesImportError(`Say first how the date ${planned.ask.example} is written: month first or day first.`);
    const fresh = planned._rows.filter((r) => r.outcome === 'new');
    if (!fresh.length) {
      throw new SalesImportError(planned.counts.already ? 'Every sale in this file is already in your list, so there is nothing to bring in.' : 'There are no sales in this file that can be brought in.');
    }
    const selling = new Selling(this.library);
    const file = this.#file(args.id);
    const eventId = args.options?.eventId || null;
    const result = this.library.db.transaction(() => {
      const sales = fresh.map((row) => {
        try {
          return selling.saveSale({
            sold_on: row.date, edition_id: row.editionId, units: row.units,
            amount: toDecimalString(money(BigInt(row.minor), row.currency)), currency: row.currency, paid_by: row.paidBy, event_id: eventId,
            notes: [row.notes, row.order ? `Order ${row.order}` : ''].filter(Boolean).join(' · '),
          }).id;
        } catch (error) {
          if (error instanceof CatalogError) throw new SalesImportError(`Row ${row.row}: ${error.message} Nothing was brought in.`);
          throw error;
        }
      });
      const counts = { ...planned.counts, sales: sales.length };
      const log = this.library.put('catalog_imports', { kind: KIND, file_name: file.fileName, counts: JSON.stringify(counts), created: JSON.stringify({ sales }) });
      return { importId: log.id, counts, totals: planned.totals };
    })();
    this.waiting.delete(args.id);
    return result;
  }

  // Takes an import back. A sale you've changed since is yours now, and stays.
  undo({ id } = {}) {
    const log = this.library.get('catalog_imports', id);
    if (!log || log.kind !== KIND) throw new SalesImportError("That import isn't in your library.");
    if (log.status === 'undone') throw new SalesImportError('That import was already undone.');
    return this.library.db.transaction(() => {
      let removed = 0;
      let kept = 0;
      for (const saleId of JSON.parse(log.created).sales) {
        const sale = this.library.get('direct_sales', saleId);
        if (!sale) continue;
        if (sale.updated_at !== sale.created_at) { kept += 1; continue; }
        this.library.remove('direct_sales', saleId);
        removed += 1;
      }
      this.library.put('catalog_imports', { id, status: 'undone' });
      return { removed, kept };
    })();
  }

  history() {
    return this.library.list('catalog_imports').filter((row) => row.kind === KIND).reverse().map((row) => ({
      id: row.id, fileName: row.file_name, status: row.status, counts: JSON.parse(row.counts), on: localDay(row.created_at),
    }));
  }

  #file(id) {
    const file = this.waiting.get(id);
    if (!file) throw new SalesImportError('That file is no longer open here. Choose it again.');
    return file;
  }

  #columns(file, mapping) {
    const columns = {};
    const taken = new Set();
    for (const { key, label } of FIELDS) {
      const at = mapping?.[key];
      if (at == null || at === '') { columns[key] = null; continue; }
      if (!Number.isInteger(at) || at < 0 || at >= file.headers.length) throw new SalesImportError(`${label} is set to a column that isn't in the file.`);
      if (taken.has(at)) throw new SalesImportError(`Two things are set to the column "${file.headers[at]}". Each column can be used once.`);
      taken.add(at);
      columns[key] = at;
    }
    if (columns.date == null) throw new SalesImportError('Choose which column holds the date of the sale.');
    if (columns.amount == null) throw new SalesImportError('Choose which column holds the money taken.');
    if (columns.title == null && columns.isbn == null) throw new SalesImportError('Choose which column says what was sold: a book or product name, or an ISBN.');
    return columns;
  }
}

module.exports = { FIELDS, SalesImportError, SalesImporter, splitProduct };
