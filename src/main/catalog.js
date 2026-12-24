'use strict';
// The catalog: books, editions and ISBNs, with the checks the database can't make by itself. Everything that reaches the
// library from a screen goes through here, so a mistake is refused in plain words instead of surfacing as a SQL error.
// Rules in this file are the ones in docs/design/data-model.md.
const { isRealDate } = require('../shared/dates');
const { parseIsbn, clean, hyphenated } = require('../shared/isbn');
const { MoneyError, money, parseTypedMoney } = require('../shared/money');
const { ROLES, roleLabel: roleName } = require('../shared/credits');
const { BUILT_IN_STORES } = require('./storage/schema');

const FORMATS = ['ebook', 'paperback', 'hardcover', 'large print', 'audiobook'];
const ISSUERS = ['bought', 'store', 'given'];

class CatalogError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CatalogError';
  }
}

class Catalog {
  constructor(library) {
    this.library = library;
  }

  // ---- Books ----------------------------------------------------------------------------------------------------

  saveBook(fields) {
    if (fields.id === undefined && !String(fields.title ?? '').trim()) throw new CatalogError('A book needs a title.');
    if ('title' in fields && !String(fields.title).trim()) throw new CatalogError('A book needs a title.');
    this.#mustExist('series', fields.series_id, 'That series');
    this.#mustExist('pen_names', fields.pen_name_id, 'That pen name');
    return this.library.put('books', fields);
  }

  // A book that still has editions can't be removed, because that would quietly drop its prices, listings and sales.
  removeBook(id) {
    const editions = this.editionsOf(id);
    if (editions.length) {
      throw new CatalogError(`This book still has ${editions.length} edition${editions.length === 1 ? '' : 's'}. Remove ${editions.length === 1 ? 'it' : 'them'} first.`);
    }
    this.library.remove('books', id);
  }

  // ---- Names: series, pen names, publisher names, people and stores ----------------------------------------------------

  saveSeries(fields) {
    this.#mustHaveName('series', fields, 'A series needs a name.');
    this.#mustExist('pen_names', fields.pen_name_id, 'That pen name');
    return this.library.put('series', fields);
  }

  savePenName(fields) {
    this.#mustHaveName('pen_names', fields, 'A pen name needs a name.');
    return this.library.put('pen_names', fields);
  }

  // The people you credit. Each is in the list once, because the check for a credit shown differently on two stores
  // goes by the person, and two spellings of one name would hide it.
  savePerson(fields) {
    this.#mustHaveName('people', fields, 'A person needs a name.');
    if ('name' in fields) {
      const name = String(fields.name).trim();
      const twin = this.library.list('people').find((p) => p.id !== fields.id && p.name.trim().toLowerCase() === name.toLowerCase());
      if (twin) throw new CatalogError(`${twin.name} is already in your list of people. Credit them from there instead of adding them again.`);
      fields = { ...fields, name };
    }
    return this.library.put('people', fields);
  }

  // A person who is still credited on an edition can't be removed, because the credit would be left pointing at nobody.
  removePerson(id) {
    const person = this.library.get('people', id);
    if (!person) throw new CatalogError("That person isn't in your list.");
    const used = this.library.db.prepare('SELECT count(*) AS n FROM credits WHERE person_id = ?').get(id).n;
    if (used) throw new CatalogError(`${person.name} is credited on ${used} edition${used === 1 ? '' : 's'}. Remove ${used === 1 ? 'that credit' : 'those credits'} first.`);
    this.library.remove('people', id);
  }

  // A publisher name with the dates it applied, because a name can change and old listings still show the old one.
  savePublisherName(fields) {
    this.#mustHaveName('publisher_names', fields, 'A publisher name needs a name.');
    this.#mustBeDate(fields.from_date, 'start date');
    this.#mustBeDate(fields.to_date, 'end date');
    const merged = { ...(fields.id ? this.library.get('publisher_names', fields.id) : null), ...fields };
    if (merged.from_date && merged.to_date && merged.to_date < merged.from_date) throw new CatalogError('The name stops before it starts.');
    return this.library.put('publisher_names', fields);
  }

  // Stores are data: add your own beside the built-in ones. A store that has listings can be switched off but not removed.
  // The built-in stores in their natural order (KDP first), then your own in the order you added them.
  stores() {
    const order = new Map(BUILT_IN_STORES.map(([id], index) => [id, index]));
    return this.library.list('stores').sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999)
      || a.created_at.localeCompare(b.created_at) || a.name.localeCompare(b.name));
  }

  saveStore(fields) {
    this.#mustHaveName('stores', fields, 'A store needs a name.');
    if ('kind' in fields && !['store', 'distributor', 'audio'].includes(fields.kind)) {
      throw new CatalogError('A store is a store, a distributor or an audio store.');
    }
    return this.library.put('stores', fields);
  }

  removeStore(id) {
    if (BUILT_IN_STORES.some(([builtIn]) => builtIn === id)) throw new CatalogError("A built-in store can't be removed. Switch it off instead.");
    const used = this.library.db.prepare('SELECT count(*) AS n FROM listings WHERE store_id = ? OR via_store_id = ?').get(id, id).n;
    if (used) throw new CatalogError(`This store has ${used} listing${used === 1 ? '' : 's'}. Switch it off instead of removing it.`);
    const account = this.library.db.prepare('SELECT name FROM accounts WHERE store_id = ?').get(id);
    if (account) throw new CatalogError(`The account "${account.name}" belongs to this store. Change that account first, or switch the store off.`);
    this.library.remove('stores', id);
  }

  // ---- Editions -------------------------------------------------------------------------------------------------

  saveEdition(fields) {
    const existing = fields.id === undefined ? null : this.library.get('editions', fields.id);
    if (!existing) {
      if (!fields.book_id) throw new CatalogError('An edition belongs to a book.');
      if (!fields.format) throw new CatalogError('Choose a format: ebook, paperback, hardcover, large print or audiobook.');
    }
    if ('book_id' in fields) this.#mustExist('books', fields.book_id, 'That book');
    if ('format' in fields && !FORMATS.includes(fields.format)) {
      throw new CatalogError(`"${fields.format}" is not a format. Use ${FORMATS.join(', ')}.`);
    }
    if (fields.release_date != null && !isRealDate(fields.release_date)) {
      throw new CatalogError(`"${fields.release_date}" is not a real date. Write it as year-month-day, such as 2027-03-14.`);
    }
    this.#mustExist('publisher_names', fields.publisher_name_id, 'That publisher name');
    for (const key of ['page_count', 'length_minutes']) {
      if (fields[key] != null && !(Number.isInteger(fields[key]) && fields[key] > 0)) {
        throw new CatalogError(`${key === 'page_count' ? 'Page count' : 'Length'} must be a whole number above zero.`);
      }
    }
    if ('format' in fields || 'page_count' in fields || 'length_minutes' in fields) {
      const format = fields.format ?? existing?.format;
      const pages = 'page_count' in fields ? fields.page_count : existing?.page_count;
      const minutes = 'length_minutes' in fields ? fields.length_minutes : existing?.length_minutes;
      if (format === 'audiobook' && pages != null) throw new CatalogError('An audiobook has a length, not a page count.');
      if (format && format !== 'audiobook' && minutes != null) throw new CatalogError('Only an audiobook has a length in minutes.');
    }
    return this.library.put('editions', fields);
  }

  editionsOf(bookId) {
    return this.library.db.prepare(
      `SELECT * FROM editions WHERE book_id = ?
       ORDER BY CASE format WHEN 'ebook' THEN 1 WHEN 'paperback' THEN 2 WHEN 'hardcover' THEN 3 WHEN 'large print' THEN 4 ELSE 5 END,
                created_at, rowid`,
    ).all(bookId);
  }

  // The ISBNs stay in your register when an edition goes: they're numbers you own, and a store may still have one.
  removeEdition(id) {
    this.library.db.transaction(() => {
      for (const isbn of this.isbnsOf(id)) this.library.put('isbns', { id: isbn.id, edition_id: null });
      for (const credit of this.creditsOf(id)) this.removeCredit(credit.id);
      this.library.remove('editions', id);
    })();
  }

  // ---- Credits: who is credited on an edition, and what each store shows -----------------------------------------

  // One person in one role on one edition. The same person can hold two roles on it (editor and proofreader).
  saveCredit(fields) {
    const existing = fields.id === undefined ? null : this.library.get('credits', fields.id);
    if (!existing && (!fields.edition_id || !fields.person_id)) throw new CatalogError('A credit is a person on an edition.');
    const merged = { ...existing, ...fields };
    if (!this.library.get('editions', merged.edition_id)) throw new CatalogError("That edition isn't in your library.");
    const person = this.library.get('people', merged.person_id);
    if (!person) throw new CatalogError("That person isn't in your list.");
    if (!ROLES.some(([role]) => role === merged.role)) throw new CatalogError(`What did ${person.name} do? Choose ${ROLES.map(([, label]) => label.toLowerCase()).join(', ')}.`);
    const twin = this.library.db.prepare('SELECT id FROM credits WHERE edition_id = ? AND person_id = ? AND role = ? AND id IS NOT ?')
      .get(merged.edition_id, merged.person_id, merged.role, existing?.id ?? null);
    if (twin) throw new CatalogError(`${person.name} is already credited as ${roleName(merged.role).toLowerCase()} on ${this.describeEdition(merged.edition_id)}.`);
    return this.library.put('credits', fields);
  }

  creditsOf(editionId) {
    return this.library.db.prepare('SELECT * FROM credits WHERE edition_id = ? ORDER BY created_at, rowid').all(editionId);
  }

  // Taking a credit off an edition takes it off every store's list too.
  removeCredit(id) {
    if (!this.library.get('credits', id)) throw new CatalogError("That credit isn't in your library.");
    this.library.db.transaction(() => {
      for (const row of this.library.db.prepare('SELECT id FROM listing_credits WHERE credit_id = ?').all(id)) this.library.remove('listing_credits', row.id);
      this.library.remove('credits', id);
    })();
  }

  // What one store shows: which of the edition's credits it names. Saving this says the store has been looked at, even when
  // it names no one, and only then can a credit it leaves out be called a difference.
  setListingCredits(listingId, creditIds) {
    const listing = this.library.get('listings', listingId);
    if (!listing) throw new CatalogError("That listing isn't in your library.");
    const wanted = [...new Set(creditIds ?? [])];
    for (const id of wanted) {
      const credit = this.library.get('credits', id);
      if (!credit || credit.edition_id !== listing.edition_id) throw new CatalogError("One of those credits isn't on this listing's edition.");
    }
    const db = this.library.db;
    db.transaction(() => {
      const have = db.prepare('SELECT id, credit_id FROM listing_credits WHERE listing_id = ?').all(listingId);
      for (const row of have) if (!wanted.includes(row.credit_id)) this.library.remove('listing_credits', row.id);
      for (const id of wanted) if (!have.some((row) => row.credit_id === id)) this.library.put('listing_credits', { listing_id: listingId, credit_id: id });
      if (!listing.credits_recorded) this.library.put('listings', { id: listingId, credits_recorded: 1 });
    })();
    return this.library.get('listings', listingId);
  }

  creditsShownOn(listingId) {
    return this.library.db.prepare('SELECT credit_id FROM listing_credits WHERE listing_id = ? ORDER BY created_at, rowid').all(listingId).map((r) => r.credit_id);
  }

  // "Book title: paperback", for messages and lists.
  describeEdition(id) {
    const edition = this.library.get('editions', id);
    if (!edition) return 'an edition that is no longer there';
    const book = this.library.get('books', edition.book_id);
    return `${book?.title || 'Untitled'}: ${edition.label ? `${edition.format}, ${edition.label}` : edition.format}`;
  }

  // ---- ISBNs ----------------------------------------------------------------------------------------------------

  // `number` may be written any way people write it. A good ISBN-10 is stored as its ISBN-13. A number that fails its
  // check digit is refused, unless `allowInvalid` is set (the move from Notion keeps what it finds, and clash checks flag it).
  addIsbn({ number, issuer = 'bought', storeId = null, editionId = null, notes = '', allowInvalid = false }) {
    if (!ISSUERS.includes(issuer)) throw new CatalogError(`Who issued it? Use ${ISSUERS.join(', ')}.`);
    const parsed = parseIsbn(number);
    let stored;
    if (parsed.ok) stored = parsed.isbn13;
    else if (allowInvalid && String(number ?? '').trim()) stored = String(number).replace(/[\s-]/g, '').toUpperCase();
    else throw new CatalogError(`${String(number ?? '').trim() || 'That'} isn't a good ISBN. ${parsed.reason}`);

    if (issuer === 'store' && !storeId) throw new CatalogError("A store's free ISBN has to say which store gave it.");
    this.#mustExist('stores', storeId, 'That store');
    this.#mustExist('editions', editionId, 'That edition');

    const taken = this.library.db.prepare('SELECT * FROM isbns WHERE isbn = ?').get(stored);
    if (taken) {
      throw new CatalogError(taken.edition_id
        ? `${stored} is already in your register, on ${this.describeEdition(taken.edition_id)}.`
        : `${stored} is already in your register, not yet on an edition.`);
    }
    return this.library.put('isbns', { isbn: stored, issuer, store_id: storeId, edition_id: editionId, notes, typed: hyphenated(number) });
  }

  // Puts right a number already in the register: a mistyped digit, the wrong issuer, or its notes.
  saveIsbn({ id, number, issuer, storeId = null, notes = '' }) {
    const isbn = this.library.get('isbns', id);
    if (!isbn) throw new CatalogError('That ISBN is not in your register.');
    if (!ISSUERS.includes(issuer)) throw new CatalogError(`Who issued it? Use ${ISSUERS.join(', ')}.`);
    const parsed = parseIsbn(number);
    // A number kept although it fails its check (from another program) can stay as it is while the rest is changed.
    const unchanged = clean(String(number ?? '')) === isbn.isbn;
    if (!parsed.ok && !unchanged) throw new CatalogError(`${String(number ?? '').trim() || 'That'} isn't a good ISBN. ${parsed.reason}`);
    const stored = parsed.ok ? parsed.isbn13 : isbn.isbn;
    if (issuer === 'store' && !storeId) throw new CatalogError("A store's free ISBN has to say which store gave it.");
    this.#mustExist('stores', storeId, 'That store');
    const taken = this.library.db.prepare('SELECT 1 FROM isbns WHERE isbn = ? AND id != ?').get(stored, id);
    if (taken) throw new CatalogError(`${stored} is already in your register.`);
    return this.library.put('isbns', { id, isbn: stored, issuer, store_id: storeId, notes, typed: hyphenated(number) || (stored === isbn.isbn ? isbn.typed : '') });
  }

  // Takes a number out of the register, and off any listing that used it.
  removeIsbn(id) {
    if (!this.library.get('isbns', id)) throw new CatalogError('That ISBN is not in your register.');
    this.library.db.transaction(() => {
      for (const { id: listingId } of this.library.db.prepare('SELECT id FROM listings WHERE isbn_id = ?').all(id)) {
        this.library.put('listings', { id: listingId, isbn_id: null });
      }
      this.library.remove('isbns', id);
    })();
    return true;
  }

  // Puts a number you already hold on an edition, or takes it off (editionId null).
  assignIsbn(isbnId, editionId) {
    if (!this.library.get('isbns', isbnId)) throw new CatalogError('That ISBN is not in your register.');
    this.#mustExist('editions', editionId, 'That edition');
    return this.library.put('isbns', { id: isbnId, edition_id: editionId });
  }

  isbnsOf(editionId) {
    return this.library.db.prepare('SELECT * FROM isbns WHERE edition_id = ? ORDER BY created_at, rowid').all(editionId);
  }

  // Numbers you own that no edition uses yet.
  spareIsbns() {
    return this.library.db.prepare('SELECT * FROM isbns WHERE edition_id IS NULL ORDER BY created_at, rowid').all();
  }

  // ---- Recordings -----------------------------------------------------------------------------------------------

  // One audio version of an audiobook. A synthesized or cloned voice is stored as it is: the clash checks, not this
  // form, say when a cloned voice has no permission on record, so a note from Notion can be kept as found.
  saveRecording(fields) {
    const existing = fields.id === undefined ? null : this.library.get('recordings', fields.id);
    if (!existing && !fields.edition_id) throw new CatalogError('A recording belongs to an audiobook edition.');
    const editionId = fields.edition_id ?? existing.edition_id;
    const edition = this.library.get('editions', editionId);
    if (!edition) throw new CatalogError("That edition isn't in your library.");
    if (edition.format !== 'audiobook') throw new CatalogError('Only an audiobook edition has recordings.');
    const merged = { ...existing, ...fields };
    if (merged.exclusive && !merged.exclusive_store_id) {
      throw new CatalogError('An exclusive deal has to say which store the recording is tied to.');
    }
    this.#mustExist('stores', fields.exclusive_store_id, 'That store');
    for (const key of ['exclusive_until', 'replaced_on', 'finished_on']) this.#mustBeDate(fields[key], key.replace(/_/g, ' '));
    if (fields.replaced_by_id != null) {
      const other = this.library.get('recordings', fields.replaced_by_id);
      if (!other) throw new CatalogError("The recording that replaces this one isn't in your library.");
      if (other.edition_id !== editionId) throw new CatalogError('A replacement has to be a recording of the same edition.');
      if (fields.replaced_by_id === fields.id) throw new CatalogError("A recording can't replace itself.");
    }
    if (fields.length_minutes != null && !(Number.isInteger(fields.length_minutes) && fields.length_minutes > 0)) {
      throw new CatalogError('Length must be a whole number of minutes above zero.');
    }
    return this.library.put('recordings', fields);
  }

  recordingsOf(editionId) {
    return this.library.db.prepare('SELECT * FROM recordings WHERE edition_id = ? ORDER BY created_at, rowid').all(editionId);
  }

  // ---- Listings -------------------------------------------------------------------------------------------------

  // One edition on one store. The route says whether it's yours directly or reaches the store through a distributor,
  // and the same edition can be at one store both ways.
  saveListing(fields) {
    const existing = fields.id === undefined ? null : this.library.get('listings', fields.id);
    if (!existing && (!fields.edition_id || !fields.store_id)) throw new CatalogError('A listing is an edition on a store.');
    const merged = { ...existing, ...fields };
    const edition = this.library.get('editions', merged.edition_id);
    if (!edition) throw new CatalogError("That edition isn't in your library.");
    this.#mustExist('stores', merged.store_id, 'That store');
    this.#mustExist('stores', fields.via_store_id, 'The distributor');

    const route = merged.route ?? 'direct';
    if (route === 'distributor') {
      if (!merged.via_store_id) throw new CatalogError('A listing that goes through a distributor has to say which one.');
      if (merged.via_store_id === merged.store_id) throw new CatalogError("A store can't be its own distributor.");
    } else if (merged.via_store_id) {
      throw new CatalogError('A listing you hold directly has no distributor. Change the route, or clear the distributor.');
    }
    if (merged.url && !/^https:\/\/\S+$/.test(merged.url)) throw new CatalogError('A link has to start with https://.');
    for (const key of ['program_from', 'program_until', 'release_date']) this.#mustBeDate(fields[key], key.replace(/_/g, ' '));
    if (merged.program_from && merged.program_until && merged.program_until < merged.program_from) {
      throw new CatalogError('The program ends before it starts.');
    }
    if (fields.isbn_id != null) {
      const isbn = this.library.get('isbns', fields.isbn_id);
      if (!isbn) throw new CatalogError("That ISBN isn't in your register.");
      if (isbn.edition_id !== merged.edition_id) {
        throw new CatalogError(`${isbn.isbn} is ${isbn.edition_id ? `on ${this.describeEdition(isbn.edition_id)}` : 'not on any edition'}, not on this one.`);
      }
    }
    if (fields.recording_id != null) {
      const recording = this.library.get('recordings', fields.recording_id);
      if (!recording) throw new CatalogError("That recording isn't in your library.");
      if (recording.edition_id !== merged.edition_id) throw new CatalogError('That recording belongs to a different edition.');
    }
    const twin = this.library.db.prepare(
      'SELECT id FROM listings WHERE edition_id = ? AND store_id = ? AND route = ? AND id IS NOT ?',
    ).get(merged.edition_id, merged.store_id, route, existing?.id ?? null);
    if (twin) {
      throw new CatalogError(`${this.describeEdition(merged.edition_id)} is already listed on ${this.library.get('stores', merged.store_id).name}${route === 'distributor' ? ' through a distributor' : ''}.`);
    }
    return this.library.put('listings', fields);
  }

  listingsOf(editionId) {
    return this.library.db.prepare('SELECT * FROM listings WHERE edition_id = ? ORDER BY created_at, rowid').all(editionId);
  }

  // A listing's prices go with it, because a price means nothing without the listing it belongs to.
  removeListing(id) {
    this.library.db.transaction(() => {
      for (const price of this.library.db.prepare('SELECT id FROM prices WHERE listing_id = ?').all(id)) this.library.remove('prices', price.id);
      for (const row of this.library.db.prepare('SELECT id FROM listing_credits WHERE listing_id = ?').all(id)) this.library.remove('listing_credits', row.id);
      this.library.remove('listings', id);
    })();
  }

  // ---- Prices ---------------------------------------------------------------------------------------------------

  // A price in one marketplace from a date. `amount` is written as people write it ("12.99"), and kept as whole units
  // of the currency's smallest coin. Setting a price again for the same day corrects that day's entry; a new day adds
  // to the history, so a sale can be compared with the price at the time.
  setPrice({ listingId, marketplace, currency, amount, fromDate, notes = '' }) {
    if (!this.library.get('listings', listingId)) throw new CatalogError("That listing isn't in your library.");
    const place = String(marketplace ?? '').trim();
    if (!place) throw new CatalogError('Which marketplace is this price for?');
    this.#mustBeDate(fromDate, 'price date');
    if (!fromDate) throw new CatalogError('A price needs the date it starts.');
    let price;
    try {
      price = parseTypedMoney(amount, currency);
    } catch (error) {
      if (!(error instanceof MoneyError)) throw error;
      if (/currency/i.test(error.message)) {
        throw new CatalogError(`${String(currency ?? '').trim() || 'No currency'} isn't a currency this app knows. Use its three-letter code, such as USD, GBP or EUR.`);
      }
      if (error.why) throw new CatalogError(error.message);
      throw new CatalogError(`"${String(amount).trim()}" isn't a price. Write it as you would on the store, such as 12.99.`);
    }
    if (price.minor < 0n) throw new CatalogError("A price can't be below zero. Use 0 for free.");
    const same = this.library.db.prepare('SELECT id FROM prices WHERE listing_id = ? AND marketplace = ? AND from_date = ?').get(listingId, place, fromDate);
    return this.library.put('prices', {
      id: same?.id, listing_id: listingId, marketplace: place, currency, amount: price.minor.toString(), from_date: fromDate, notes,
    });
  }

  // What the price was on a day, per marketplace: the latest one that had started by then.
  pricesOn(listingId, date) {
    const rows = this.library.db.prepare(
      `SELECT * FROM prices WHERE listing_id = ? AND from_date <= ? ORDER BY marketplace, from_date DESC, id`,
    ).all(listingId, date);
    const seen = new Set();
    const current = [];
    for (const row of rows) {
      if (seen.has(row.marketplace)) continue;
      seen.add(row.marketplace);
      current.push({ ...row, money: money(BigInt(row.amount), row.currency) });
    }
    return current;
  }

  priceHistory(listingId, marketplace) {
    return this.library.db.prepare('SELECT * FROM prices WHERE listing_id = ? AND marketplace = ? ORDER BY from_date, id')
      .all(listingId, marketplace).map((row) => ({ ...row, money: money(BigInt(row.amount), row.currency) }));
  }

  // ---- internals ------------------------------------------------------------------------------------------------

  // A name has to be there when a record is made, and can't be blanked later.
  #mustHaveName(table, fields, message) {
    const making = fields.id === undefined || !this.library.get(table, fields.id);
    if ((making || 'name' in fields) && !String(fields.name ?? '').trim()) throw new CatalogError(message);
  }

  #mustBeDate(value, what) {
    if (value != null && !isRealDate(value)) {
      throw new CatalogError(`"${value}" is not a real date for the ${what}. Write it as year-month-day, such as 2027-03-14.`);
    }
  }

  #mustExist(table, id, what) {
    if (id == null) return;
    if (!this.library.get(table, id)) throw new CatalogError(`${what} isn't in your library.`);
  }
}

module.exports = { Catalog, CatalogError, FORMATS, ISSUERS };
