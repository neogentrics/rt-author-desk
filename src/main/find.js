'use strict';
// Finding things: every record Go to can search, and the views of the book list a person has saved.
const { CatalogError } = require('./catalog');
const { cleanFilter } = require('../shared/arrange');
const { displayIsbn } = require('../shared/isbn');

// Each record: what kind it is, what to call it, a line about it, more words it can be found by, and where it lives.
function findRecords(library, { describeEdition }) {
  const books = new Map(library.list('books').map((b) => [b.id, b]));
  const editions = new Map(library.list('editions').map((e) => [e.id, e]));
  const stores = new Map(library.list('stores').map((s) => [s.id, s.name]));
  const out = [];
  const add = (kind, label, detail, hash, ...words) => out.push({ kind, label: label || 'Untitled', detail: detail ?? '', hash, words: words.filter(Boolean).join(' ') });
  const bookHash = (id) => (books.has(id) ? `#/book/${encodeURIComponent(id)}` : null);

  for (const l of library.list('listings')) {
    const e = l.notes ? editions.get(l.edition_id) : null;
    if (e && bookHash(e.book_id)) add('Listing', `${describeEdition(e.id)} on ${stores.get(l.store_id) ?? 'a store'}`, 'Listing notes', bookHash(e.book_id), l.notes);
  }
  for (const e of editions.values()) {
    if (bookHash(e.book_id)) add('Edition', describeEdition(e.id), 'Edition', bookHash(e.book_id), e.label, e.notes);
  }
  for (const i of library.list('isbns')) {
    const edition = editions.get(i.edition_id);
    add('ISBN', displayIsbn(i.isbn, i.typed), edition ? describeEdition(edition.id) : 'Not used yet', (edition && bookHash(edition.book_id)) || '#/isbns', i.isbn, i.notes);
  }
  for (const s of library.list('series')) add('Series', s.name, 'Series', '#/names', s.notes);
  for (const p of library.list('pen_names')) add('Pen name', p.name, 'Pen name', '#/names', p.notes);
  for (const p of library.list('publisher_names')) add('Publisher', p.name, 'Publisher name', '#/names', p.notes);
  for (const p of library.list('people')) add('Person', p.name, 'Person', '#/names', p.notes);
  for (const s of library.list('stores')) if (s.active !== 0) add('Store', s.name, 'Store', '#/names', s.notes);
  for (const a of library.list('accounts')) add('Account', a.name, stores.get(a.store_id) ?? 'Account', '#/accounts', a.login_email, a.account_number, a.notes);
  for (const c of library.list('campaigns')) add('Campaign', c.name, 'Campaign', '#/promotion', c.notes);
  for (const e of library.list('events')) add('Event', e.name, e.held_on, '#/selling', e.place, e.notes);
  for (const j of library.list('jobs')) add('Checklist', j.title, 'Checklist job', '#/checklist', j.notes);
  // A book's own notes and subtitle find the book; books are listed from their own call.
  for (const b of books.values()) if (b.notes || b.subtitle) add('Book notes', b.title, b.notes ? 'Matched in its notes or subtitle' : b.subtitle, bookHash(b.id), b.subtitle, b.notes);
  return out;
}

class SavedViews {
  constructor(library) {
    this.library = library;
  }

  list() {
    return this.library.list('saved_views').map((v) => {
      let filter = {};
      try { filter = cleanFilter(JSON.parse(v.filter)); } catch { /* a view that can't be read shows everything */ }
      return { id: v.id, name: v.name, filter };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }

  // One view for each name: saving under a name again replaces it.
  save({ name, filter } = {}) {
    const called = String(name ?? '').trim().slice(0, 60);
    if (!called) throw new CatalogError('Give the view a name, such as "Ebooks not yet live".');
    const clean = cleanFilter(filter);
    if (!Object.keys(clean).length) throw new CatalogError('Choose something to show first: a view with no filter is the whole list.');
    const twin = this.library.list('saved_views').find((v) => v.name.toLowerCase() === called.toLowerCase());
    return this.library.put('saved_views', { ...(twin ? { id: twin.id } : {}), name: called, filter: JSON.stringify(clean) });
  }

  remove(id) {
    if (!this.library.get('saved_views', id)) throw new CatalogError("That view isn't in your list.");
    this.library.remove('saved_views', id);
  }
}

module.exports = { SavedViews, findRecords };
