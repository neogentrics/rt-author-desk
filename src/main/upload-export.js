'use strict';
// "Export for upload" (#48): one folder for one book and one store, holding the files that store is sent and a text file of the details to
// paste into its pages, with what is missing said at the top. It copies the files; the originals are never changed.
const fs = require('node:fs');
const path = require('node:path');
const { displayIsbn } = require('../shared/isbn');
const { takes } = require('../shared/store-formats');
const { KINDS, KINDS_FOR, filesOf } = require('../shared/upload-files');
const { format: formatMoney, money } = require('../shared/money');
const { Catalog } = require('./catalog');

class UploadError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UploadError';
  }
}

// A name Windows, macOS and Linux all accept.
const safe = (text) => String(text).replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80) || 'Book';

function fresh(parent, name) {
  for (let n = 1; ; n += 1) {
    const folder = path.join(parent, n === 1 ? name : `${name} (${n})`);
    if (!fs.existsSync(folder)) return folder;
  }
}

function exportForUpload(library, { bookId, storeId }, parent, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const catalog = new Catalog(library);
  const book = library.get('books', bookId);
  const store = library.get('stores', storeId);
  if (!book || !store) throw new UploadError('Choose a book and a store.');
  const editions = catalog.editionsOf(bookId).filter((e) => takes(store, e.format));
  if (!editions.length) throw new UploadError(`${book.title} has no edition that ${store.name} takes.`);

  const named = (table, id) => (id ? library.get(table, id)?.name ?? '' : '');
  const folder = fresh(parent, safe(`${book.title} - ${store.name}`));
  fs.mkdirSync(folder, { recursive: true });
  const missing = [];
  const copied = [];
  const blocks = [];

  for (const edition of editions) {
    const what = `${edition.format}${edition.label ? ` ${edition.label}` : ''}`;
    const into = path.join(folder, safe(what));
    fs.mkdirSync(into, { recursive: true });
    const attached = filesOf(edition);
    for (const kind of KINDS_FOR[edition.format] ?? []) {
      const from = attached[kind];
      if (!from) { missing.push(`${what}: no ${KINDS[kind].toLowerCase()} is attached.`); continue; }
      if (!fs.existsSync(from)) { missing.push(`${what}: the ${KINDS[kind].toLowerCase()} is no longer at ${from}.`); continue; }
      const to = path.join(into, `${kind} - ${path.basename(from)}`);
      fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false });
      copied.push(path.relative(folder, to));
    }
    if (edition.cover_status !== 'final') missing.push(`${what}: the cover is not marked final.`);
    if (edition.files_status !== 'final') missing.push(`${what}: the files are not marked final.`);
    const isbns = catalog.isbnsOf(edition.id).map((i) => displayIsbn(i.isbn, i.typed));
    const print = !['ebook', 'audiobook'].includes(edition.format);
    if (print && !isbns.length) missing.push(`${what}: no ISBN.`);
    const listing = catalog.listingsOf(edition.id).find((l) => l.store_id === storeId);
    const prices = listing ? catalog.pricesOn(listing.id, today).map((p) => `${p.marketplace} ${formatMoney(p.money ?? money(BigInt(p.amount), p.currency))}`) : [];
    if (!prices.length) missing.push(`${what}: no price is set for ${store.name}.`);
    blocks.push([
      what.toUpperCase(),
      ['ISBN', isbns.join(', ')],
      ['Price', prices.join(', ')],
      ['Pages', edition.page_count],
      ['Trim size', edition.trim_size],
      ['Paper', edition.paper],
      ['Length in minutes', edition.length_minutes],
      ['Publisher', named('publisher_names', edition.publisher_name_id)],
      ['Release date', edition.release_date],
    ]);
  }
  if (!String(book.description ?? '').trim()) missing.unshift('The book has no description.');
  if (!String(book.keywords ?? '').trim()) missing.unshift('The book has no keywords.');

  const line = ([label, value]) => (value === null || value === undefined || value === '' ? null : `${label}: ${value}`);
  const text = [
    `${book.title} for ${store.name}`,
    '',
    missing.length ? 'STILL MISSING' : 'Nothing the app checks for is missing.',
    ...missing.map((m) => `- ${m}`),
    '',
    line(['Title', book.title]),
    line(['Subtitle', book.subtitle]),
    line(['Series', named('series', book.series_id)]),
    line(['Number in the series', book.series_number]),
    line(['Author', named('pen_names', book.pen_name_id)]),
    line(['Keywords', book.keywords]),
    '',
    'DESCRIPTION',
    String(book.description ?? ''),
    ...blocks.flatMap(([heading, ...rows]) => ['', heading, ...rows.map(line)]),
  ].filter((l) => l !== null).join('\r\n');
  fs.writeFileSync(path.join(folder, 'what to paste.txt'), `${text}\r\n`, 'utf8');
  return { folder, copied, missing };
}

module.exports = { UploadError, exportForUpload, safe };
