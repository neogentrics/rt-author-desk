'use strict';
// What Claude can ask for, and the one place it is decided what it gets. Every call is checked again from the start: that Connect Claude is on,
// that the library is open, and for money, that the author switched that on too. Nothing here changes anything.
const { roleLabel } = require('../../shared/credits');
const { toDecimalString } = require('../../shared/money');
const { displayIsbn } = require('../../shared/isbn');
const { Catalog } = require('../catalog');
const { findClashes } = require('../clashes');
const { Importer } = require('../importer');
const { ToolError } = require('./text');

const SAY = {
  off: 'Connect Claude is turned off in RT Author Desk.',
  closed: 'No library is open in RT Author Desk, or the made-up sample catalog is showing. Ask the author to open their own library.',
  money: 'The author has not let Claude read sales and royalties. They choose that in Preferences, under Claude.',
  book: 'That book is not in the library. Use get_library for the ids.',
};

// Money as words a reader can't mistake: { amount, currency }.
const plain = (value) => JSON.parse(JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? v.toString() : v && typeof v === 'object' && typeof v.minor === 'bigint' ? { amount: toDecimalString(v), currency: v.currency } : v)));

function createTools({ library, access, now = () => new Date() }) {
  const today = () => { const d = now(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  const tools = {
    get_library(lib) {
      const name = (table) => (id) => (id ? lib.get(table, id)?.name ?? null : null);
      return {
        books: lib.list('books').map((b) => ({ id: b.id, title: b.title, subtitle: b.subtitle, series: name('series')(b.series_id), series_number: b.series_number, pen_name: name('pen_names')(b.pen_name_id), status: b.business_status })),
        stores: new Catalog(lib).stores().map((s) => ({ name: s.name, kind: s.kind, active: Boolean(s.active) })),
      };
    },
    get_book(lib, { book_id }) {
      const catalog = new Catalog(lib);
      const book = typeof book_id === 'string' ? lib.get('books', book_id) : null;
      if (!book) throw new ToolError(SAY.book);
      const name = (table, id) => (id ? lib.get(table, id)?.name ?? null : null);
      return {
        title: book.title, subtitle: book.subtitle, status: book.business_status, description: book.description, keywords: book.keywords, notes: book.notes,
        series: name('series', book.series_id), series_number: book.series_number, pen_name: name('pen_names', book.pen_name_id),
        // Where the author's files are on this computer is not passed on.
        editions: catalog.editionsOf(book.id).map((e) => ({
          format: e.format, label: e.label, pages: e.page_count, minutes: e.length_minutes, trim_size: e.trim_size, paper: e.paper, release_date: e.release_date,
          cover: e.cover_status, files: e.files_status, publisher_name: name('publisher_names', e.publisher_name_id),
          isbns: catalog.isbnsOf(e.id).map((i) => displayIsbn(i.isbn, i.typed)),
          credits: catalog.creditsOf(e.id).map((c) => ({ name: name('people', c.person_id), role: roleLabel(c.role) })),
          listings: catalog.listingsOf(e.id).map((l) => ({
            store: name('stores', l.store_id), status: l.status, through: name('stores', l.via_store_id), id_on_store: l.store_item_id, link: l.url, release_date: l.release_date,
            prices: catalog.pricesOn(l.id, today()).map((p) => ({ marketplace: p.marketplace, amount: toDecimalString(p.money), currency: p.currency })),
          })),
        })),
      };
    },
    list_clashes(lib) {
      return findClashes(lib, { today: today() }).map((c) => ({ severity: c.severity, title: c.title, detail: c.detail, action: c.action, book_id: c.book_id }));
    },
    get_earnings(lib) {
      if (!access.money) throw new ToolError(SAY.money);
      return plain(new Importer(lib, { now }).earnedVsPaid());
    },
  };

  return async (name, params = {}) => {
    if (!access.on) throw new ToolError(SAY.off);
    const lib = library();
    if (!lib) throw new ToolError(SAY.closed);
    if (!Object.hasOwn(tools, name)) throw new ToolError('Unknown tool.');
    return tools[name](lib, params ?? {});
  };
}

module.exports = { SAY, createTools };
