'use strict';
// The listing kit: one description, keyword list and category list for each book, a version of each for a store that needs
// its own, the limits each store sets, and the author's own checklist for each store. The app never signs in to a store.
const { CatalogError } = require('./catalog');
const { KNOWN_LIMITS } = require('../shared/launch');

const FIELDS = ['description', 'keywords', 'categories'];
const LIMITS = ['description_chars', 'keywords_count', 'keyword_chars', 'keywords_chars', 'categories_count'];
// Keywords and categories are written one to a line, or with commas or semicolons between them.
const split = (text) => String(text ?? '').split(/[\n;,]+/).map((part) => part.trim()).filter(Boolean);
// A category is often written with commas inside its path, so only lines and semicolons part them.
const lines = (text) => String(text ?? '').split(/[\n;]+/).map((part) => part.trim()).filter(Boolean);
const chars = (text) => [...text].length;

// How a store's text stands against its limits, in words a person can act on.
function check(text, limits) {
  const out = [];
  const keywords = split(text.keywords);
  const over = (what, has, most) => { if (most && has > most) out.push(`${what}: ${has}, and the limit is ${most}.`); };
  over('Characters in the description', chars(text.description ?? ''), limits.description_chars);
  over('Keywords', keywords.length, limits.keywords_count);
  if (limits.keyword_chars) {
    for (const word of keywords) if (chars(word) > limits.keyword_chars) out.push(`"${word}" has ${chars(word)} characters, and a keyword may have ${limits.keyword_chars}.`);
  }
  over('Characters in all the keywords', chars(keywords.join(';')), limits.keywords_chars);
  over('Categories', lines(text.categories).length, limits.categories_count);
  return out;
}

class Kit {
  constructor(library) {
    this.library = library;
  }

  #need(table, id, message) {
    const row = id ? this.library.get(table, id) : null;
    if (!row) throw new CatalogError(message);
    return row;
  }

  #copy(bookId, storeId) {
    return this.library.list('store_copy').find((c) => c.book_id === bookId && c.store_id === storeId);
  }

  // Without a store it saves the book's own text; with one, that store's version. A store field left empty follows the book's.
  save(fields) {
    const book = this.#need('books', fields.book_id, "That book isn't in your catalog.");
    const text = {};
    for (const key of FIELDS) if (key in fields) text[key] = String(fields[key] ?? '').replace(/\r\n/g, '\n').trim();
    if (!fields.store_id) return this.library.put('books', { id: book.id, ...text });
    this.#need('stores', fields.store_id, "That store isn't in your list.");
    const existing = this.#copy(book.id, fields.store_id);
    return this.library.put('store_copy', { ...(existing ? { id: existing.id } : { book_id: book.id, store_id: fields.store_id }), ...text });
  }

  limitsFor(store) {
    const row = this.library.list('store_limits').find((l) => l.store_id === store.id);
    if (row) return Object.fromEntries(LIMITS.map((key) => [key, row[key] ?? null]));
    const known = KNOWN_LIMITS.find((k) => k.name.test(store.name)) ?? {};
    return Object.fromEntries(LIMITS.map((key) => [key, known[key] ?? null]));
  }

  saveLimits(fields) {
    const store = this.#need('stores', fields.store_id, "That store isn't in your list.");
    const record = {};
    for (const key of LIMITS) {
      const text = String(fields[key] ?? '').trim();
      const n = Number(text);
      if (text && (!Number.isInteger(n) || n < 1 || n > 1_000_000)) throw new CatalogError('A limit is a whole number, 1 or more. Leave it empty if there is none.');
      record[key] = text ? n : null;
    }
    const existing = this.library.list('store_limits').find((l) => l.store_id === store.id);
    return this.library.put('store_limits', { ...(existing ? { id: existing.id } : { store_id: store.id }), ...record });
  }

  addCheck(fields) {
    this.#need('stores', fields.store_id, "That store isn't in your list.");
    const title = String(fields.title ?? '').trim();
    if (!title) throw new CatalogError('Write what is to be checked.');
    const position = 1 + Math.max(0, ...this.library.list('listing_checks').map((c) => c.position));
    return this.library.put('listing_checks', { store_id: fields.store_id, title, position });
  }

  // A starting point for a store that has no checklist yet.
  addStarterChecks(storeId) {
    this.#need('stores', storeId, "That store isn't in your list.");
    if (this.library.list('listing_checks').some((c) => c.store_id === storeId)) throw new CatalogError('This store already has a checklist.');
    const titles = ['Title and subtitle match the cover', 'Description pasted and its layout looked at', 'Keywords and categories chosen', 'Cover uploaded and looked at small', 'Files uploaded and previewed', 'Price set in each currency', 'Release date or pre-order date right'];
    this.library.db.transaction(() => { for (const title of titles) this.addCheck({ store_id: storeId, title }); })();
    return titles.length;
  }

  tick({ check_id, edition_id, done }, { today } = {}) {
    this.#need('listing_checks', check_id, "That item isn't on the checklist.");
    this.#need('editions', edition_id, "That edition isn't in your catalog.");
    const existing = this.library.list('listing_ticks').find((t) => t.check_id === check_id && t.edition_id === edition_id);
    if (!done) {
      if (existing) this.library.remove('listing_ticks', existing.id);
      return null;
    }
    return existing ?? this.library.put('listing_ticks', { check_id, edition_id, done_on: today });
  }

  view(bookId) {
    const book = this.#need('books', bookId, "That book isn't in your catalog.");
    const own = Object.fromEntries(FIELDS.map((key) => [key, book[key] ?? '']));
    const editions = this.library.list('editions').filter((e) => e.book_id === bookId);
    const editionIds = new Set(editions.map((e) => e.id));
    const listings = this.library.list('listings').filter((l) => editionIds.has(l.edition_id));
    const checks = this.library.list('listing_checks').sort((a, b) => a.position - b.position);
    const ticks = new Set(this.library.list('listing_ticks').map((t) => `${t.check_id} ${t.edition_id}`));
    // The stores this book is listed in come first; the others can still be prepared.
    const stores = this.library.list('stores').map((store) => {
      const version = this.#copy(bookId, store.id);
      const text = Object.fromEntries(FIELDS.map((key) => [key, version?.[key] || own[key]]));
      const limits = this.limitsFor(store);
      const mine = checks.filter((c) => c.store_id === store.id);
      return {
        id: store.id,
        name: store.name,
        listed: listings.some((l) => l.store_id === store.id),
        own: Object.fromEntries(FIELDS.map((key) => [key, version?.[key] ?? ''])),
        text,
        limits,
        problems: check(text, limits),
        checks: mine.map((c) => ({ id: c.id, title: c.title, ticked: editions.map((e) => ({ edition_id: e.id, format: e.format, done: ticks.has(`${c.id} ${e.id}`) })) })),
      };
    }).sort((a, b) => Number(b.listed) - Number(a.listed) || a.name.localeCompare(b.name));
    return { book_id: bookId, title: book.title || 'Untitled', own, stores };
  }
}

module.exports = { Kit, check, lines, split };
