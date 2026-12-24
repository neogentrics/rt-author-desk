'use strict';
// What happened to a book: every change to it, its editions, its listings and their prices, with a way to put one change back.
// The library notes the old and new value of each field as it saves (Library.put), and the whole record when one is removed.
// Changes made before 1.13 have no values: they are still listed, with the fields that changed.
const { money, format } = require('../shared/money');
const { CatalogError } = require('./catalog');

const FIELDS = {
  title: 'Title', subtitle: 'Subtitle', series_id: 'Series', series_number: 'Number in the series', pen_name_id: 'Pen name',
  business_status: 'Where it is', story_link: 'Story link', notes: 'Notes', description: 'Description', keywords: 'Keywords',
  categories: 'Categories', book_id: 'Book', format: 'Format', label: 'Label', page_count: 'Pages', trim_size: 'Trim size', paper: 'Paper',
  length_minutes: 'Length in minutes', cover_status: 'Cover', files_status: 'Files', upload_files: 'Upload files', release_date: 'Release date',
  publisher_name_id: 'Publisher name', edition_id: 'Edition', store_id: 'Store', store_item_id: "The store's number", url: 'Link',
  status: 'Status', publisher_shown: 'Publisher shown', route: 'Route', via_store_id: 'Distributor', program: 'Program',
  program_exclusive: 'Exclusive to the program', program_from: 'Program from', program_until: 'Program until', isbn_id: 'ISBN',
  recording_id: 'Recording', credits_recorded: 'Credits recorded', reaches: 'Places it reaches', marketplace: 'Marketplace',
  currency: 'Currency', amount: 'Amount', from_date: 'From', listing_id: 'Listing',
};
// Held as lists the app manages itself: the history says they changed, and leaves them out of an undo.
const UNSHOWN = new Set(['upload_files', 'reaches', 'credits_recorded']);
const UNDOABLE = { books: 'saveBook', editions: 'saveEdition', listings: 'saveListing' };
const REFERS = { series_id: 'series', pen_name_id: 'pen_names', publisher_name_id: 'publisher_names', store_id: 'stores', via_store_id: 'stores' };

const parse = (text) => {
  try { return text ? JSON.parse(text) : null; } catch { return null; }
};
const capital = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);

function shownValue(library, field, value) {
  if (value === null || value === undefined || value === '') return 'nothing';
  if (REFERS[field]) return library.get(REFERS[field], value)?.name ?? 'one that was removed';
  if (field === 'isbn_id') return library.get('isbns', value)?.isbn ?? 'one that was removed';
  if (field === 'recording_id') return 'a recording';
  if (field === 'program_exclusive') return value ? 'yes' : 'no';
  return String(value);
}

const priceText = (row) => {
  try { return format(money(BigInt(row.amount), row.currency)); } catch { return `${row.amount} ${row.currency}`; }
};

// The records that are, or once were, part of this book, with what to call each.
function recordsOf(library, catalog, bookId) {
  const changes = (table) => library.db.prepare('SELECT * FROM changes WHERE record_table = ? ORDER BY seq').all(table);
  const rows = (table) => {
    const found = new Map(library.list(table).map((row) => [row.id, row]));
    for (const change of changes(table)) {
      const was = parse(change.diff)?.$was;
      if (was && !found.has(change.record_id)) found.set(change.record_id, was);
    }
    return found;
  };
  const stores = new Map(library.list('stores').map((s) => [s.id, s.name]));
  const known = new Map(); // "table:id" -> { name, row }
  const book = library.get('books', bookId);
  known.set(`books:${bookId}`, { name: 'The book', row: book });
  const editions = new Set();
  for (const [id, row] of rows('editions')) {
    if (row.book_id !== bookId) continue;
    editions.add(id);
    known.set(`editions:${id}`, { name: [capital(row.format), row.label].filter(Boolean).join(', '), row });
  }
  const listings = new Set();
  for (const [id, row] of rows('listings')) {
    if (!editions.has(row.edition_id)) continue;
    listings.add(id);
    known.set(`listings:${id}`, { name: `${known.get(`editions:${row.edition_id}`).name} on ${stores.get(row.store_id) ?? 'a removed store'}`, row });
  }
  for (const [id, row] of rows('prices')) {
    if (!listings.has(row.listing_id)) continue;
    known.set(`prices:${id}`, { name: `${known.get(`listings:${row.listing_id}`).name}, price in ${row.marketplace}`, row });
  }
  return known;
}

function changesOf(library, known) {
  const all = library.db.prepare("SELECT * FROM changes WHERE record_table IN ('books', 'editions', 'listings', 'prices') ORDER BY seq").all();
  return all.filter((c) => known.has(`${c.record_table}:${c.record_id}`));
}

// Newest first. `stale` marks a change whose values have since been changed again.
function bookHistory(library, catalog, bookId) {
  const known = recordsOf(library, catalog, bookId);
  if (!known.get(`books:${bookId}`).row) throw new CatalogError("That book isn't in your library.");
  const seen = new Set();
  const gone = new Set();
  const entries = [];
  const listed = []; // where it has been listed: added, status, price and removal, oldest first
  for (const change of changesOf(library, known)) {
    const key = `${change.record_table}:${change.record_id}`;
    const { name, row } = known.get(key);
    const diff = parse(change.diff);
    const current = library.get(change.record_table, change.record_id);
    const first = !seen.has(key);
    seen.add(key);
    const entry = { seq: change.seq, at: change.at, by: change.source, what: name, kind: 'changed', changes: [], canUndo: false, stale: false };
    if (change.op === 'remove') {
      entry.kind = 'removed';
      gone.add(key);
    } else if (gone.delete(key)) {
      entry.kind = 'brought back';
    } else if (first) {
      entry.kind = 'added';
    } else {
      const fields = change.fields ? change.fields.split(',') : [];
      if (diff) {
        for (const [field, [from, to]] of Object.entries(diff)) {
          if (UNSHOWN.has(field)) { entry.changes.push({ field: FIELDS[field] ?? field }); continue; }
          entry.changes.push({ field: FIELDS[field] ?? field, from: shownValue(library, field, from), to: shownValue(library, field, to) });
          if (current && (current[field] ?? null) !== to) entry.stale = true;
        }
        entry.canUndo = Boolean(current && UNDOABLE[change.record_table] && Object.keys(diff).some((f) => !UNSHOWN.has(f)));
      } else {
        entry.changes = fields.map((field) => ({ field: FIELDS[field] ?? field }));
      }
      if (!entry.changes.length) continue; // saved with nothing different
    }
    entries.push(entry);

    const note = (what) => listed.push({ at: change.at, on: change.record_table === 'prices' ? known.get(`listings:${row.listing_id}`).name : name, what });
    if (change.record_table === 'listings') {
      if (entry.kind === 'added') note(`Listed, ${diff?.$new?.status ?? 'planned'}`);
      else if (entry.kind === 'removed') note('Taken off the list');
      else if (entry.kind === 'brought back') note('Put back on the list');
      else if (diff?.status) note(`Now ${diff.status[1]}`);
    } else if (change.record_table === 'prices' && entry.kind !== 'removed') {
      const now = diff?.$new ?? (diff?.amount ? { ...row, amount: diff.amount[1], currency: diff.currency?.[1] ?? row.currency } : first ? row : null);
      if (now) note(`Price in ${row.marketplace}: ${priceText(now)} from ${diff?.$new?.from_date ?? row.from_date}`);
    }
  }
  return { entries: entries.reverse(), listed };
}

// Puts one change back, through the same checks as typing it. The undo is itself a change, so it can be undone too.
function undoChange(library, catalog, seq) {
  const change = library.db.prepare('SELECT * FROM changes WHERE seq = ?').get(seq);
  const diff = parse(change?.diff);
  const method = change && UNDOABLE[change.record_table];
  if (!method || !diff || diff.$new || diff.$was) throw new CatalogError("That change can't be undone.");
  if (!library.get(change.record_table, change.record_id)) throw new CatalogError('It has been removed since. Look in the Trash.');
  const back = Object.fromEntries(Object.entries(diff).filter(([field]) => !UNSHOWN.has(field)).map(([field, [from]]) => [field, from]));
  library.during('undo', () => catalog[method]({ id: change.record_id, ...back }));
  return true;
}

module.exports = { bookHistory, undoChange };
