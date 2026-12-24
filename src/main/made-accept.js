'use strict';
// Accepting a finished book another app sent word of: it sets the edition's page count, trim size and files, and its ISBN, on a book the
// person chooses. Nothing here runs until they press Accept.
const { CatalogError } = require('./catalog');
const { parseIsbn } = require('../shared/isbn');

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

// "5.5x8.5" as this app writes a trim size; anything else as it came.
const trimSize = (trim) => String(trim ?? '').replace(/^(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)$/i, '$1 x $2 in');

// The book this is probably about: the one the sender's id meant last time, or else the one with the same title.
function suggestBook(library, made, record) {
  const known = made.bookFor(record.book_id);
  if (known && library.get('books', known)) return known;
  return library.list('books').find((b) => same(b.title, record.title))?.id ?? '';
}

function acceptFinished(library, catalog, made, { id, bookId } = {}) {
  const record = made.get(id);
  if (!record) throw new CatalogError("That one isn't waiting any more.");
  const done = library.db.transaction(() => {
    const warnings = [];
    let book = bookId ? library.get('books', bookId) : null;
    if (bookId && !book) throw new CatalogError("That book isn't in your library.");
    if (!book) {
      const pen = library.list('pen_names').find((p) => same(p.name, record.author));
      book = catalog.saveBook({ title: record.title, business_status: 'in progress', ...(pen ? { pen_name_id: pen.id } : {}) });
    }

    const parsed = record.isbn ? parseIsbn(record.isbn) : null;
    const held = parsed?.ok ? library.list('isbns').find((i) => i.isbn === parsed.isbn13) : null;
    const choices = catalog.editionsOf(book.id).filter((e) => e.format === record.format);
    const edition = choices.find((e) => e.id === held?.edition_id) ?? choices[0];
    const line = `Print files made in RT Press on ${record.date}${record.printer ? ` for ${record.printer}` : ''}.`;
    const notes = edition?.notes ?? '';
    const saved = catalog.saveEdition({
      ...(edition ? { id: edition.id } : {}),
      book_id: book.id,
      format: record.format,
      page_count: record.pages,
      ...(record.trim ? { trim_size: trimSize(record.trim) } : {}),
      files_status: 'final',
      notes: notes.includes(line) ? notes : [notes, line].filter(Boolean).join('\n'),
    });
    const editionId = saved.id ?? edition.id;

    if (record.isbn) {
      if (!parsed.ok) warnings.push(`The ISBN it sent (${record.isbn}) isn't a good number, so it was left out.`);
      else if (!held) catalog.addIsbn({ number: parsed.isbn13, editionId });
      else if (!held.edition_id) catalog.assignIsbn(held.id, editionId);
      else if (held.edition_id !== editionId) warnings.push(`ISBN ${record.isbn} is already on another edition (${catalog.describeEdition(held.edition_id)}), so it was left there.`);
    }
    return { bookId: book.id, warnings };
  })();
  made.remember(record.book_id, done.bookId);
  made.remove(record.id);
  return done;
}

module.exports = { acceptFinished, suggestBook, trimSize };
