'use strict';
// Everything the window may ask the app to do. The window never sees the database: it names one of these calls, and gets
// back plain data or a plain-words problem. Kept apart from Electron so it's tested like any other module.
const { Accounts } = require('./accounts');
const { Checklist } = require('./checklist');
const { Costs } = require('./costs');
const { Selling } = require('./selling');
const { Launches } = require('./launch');
const { Kit } = require('./kit');
const { Promotion } = require('./promotion');
const { SavedViews, findRecords } = require('./find');
const { acceptFinished, suggestBook } = require('./made-accept');
const { bookHistory, undoChange } = require('./history');
const { CHANNELS, COUNT_FIELDS, SPEND_FIELDS } = require('../shared/promotion');
const { TASK_KINDS } = require('../shared/launch');
const { readThrough } = require('./year-end');
const { COPY_KINDS, PAID_BY } = require('../shared/selling');
const { COST_CATEGORIES, INCOME_CATEGORIES, SPLITS } = require('../shared/costs');
const { JOB_STATUSES, PHASES } = require('../shared/checklist');
const { Catalog, CatalogError } = require('./catalog');
const { ROLES, roleLabel } = require('../shared/credits');
const { ROUTES, placeName, routeFor } = require('../shared/distribution');
const { KINDS, PERIODS, PRIORITIES, STATUSES } = require('../shared/accounts');
const { ClashError, dismissClash, findClashes, restoreClash } = require('./clashes');
const { BookImportError, BookImporter } = require('./books-import');
const { SalesImportError, SalesImporter } = require('./sales-import');
const { Calculator, CalculatorError } = require('./calculator');
const { ImportError, Importer } = require('./importer');
const { RoyaltyError, royalties } = require('./royalties');
const { Trash } = require('./trash');
const { BUILT_IN_STORES } = require('./storage/schema');
const { audiobookTracker, desk, releaseCalendar, storeGrid, reachOf } = require('./views');
const { today: todayOf } = require('../shared/dates');
const { saleFormat, suggestEditions } = require('../shared/sale-format');
const { displayIsbn } = require('../shared/isbn');
const { MoneyError, format, toDecimalString } = require('../shared/money');

const FRIENDLY = [BookImportError, SalesImportError, CalculatorError, CatalogError, ClashError, ImportError, MoneyError, RoyaltyError];

function mostUsed(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function createApi(library, { now = () => new Date(), locale, made = null } = {}) {
  const catalog = new Catalog(library);
  const accounts = new Accounts(library);
  const checklist = new Checklist(library);
  const costs = new Costs(library);
  const selling = new Selling(library);
  const launches = new Launches(library);
  const kit = new Kit(library);
  const promotion = new Promotion(library);
  const views = new SavedViews(library);
  // Finished books waiting to be accepted. The made-up catalog has no list, so it shows none.
  const finished = () => (made?.list() ?? []).map((r) => ({ ...r, match: suggestBook(library, made, r) }));
  const importer = new Importer(library, { locale, now });
  const booksImporter = new BookImporter(library);
  const salesImporter = new SalesImporter(library);
  const calculator = new Calculator(library, { locale, now });
  const trash = new Trash(library, { now });
  const today = () => todayOf(now());
  const options = () => ({ today: today(), locale });
  const named = (table) => (id) => (id ? library.get(table, id)?.name ?? null : null);
  const storeName = named('stores');

  const priceRows = (listingId) => catalog.pricesOn(listingId, today()).map((price) => ({
    id: price.id,
    marketplace: price.marketplace,
    currency: price.currency,
    amount: toDecimalString(price.money),
    shown: format(price.money, locale),
    from_date: price.from_date,
  }));

  const calls = {
    // ---- The Desk and the lists around it ----
    desk: () => ({ ...desk(library, options()), launchBlockers: launches.blocking(options()), launchesAhead: launches.list(options()).filter((l) => l.days >= 0).length, views: views.list(), finished: finished() }),
    calendar: ({ includePast = false } = {}) => releaseCalendar(library, { today: today(), includePast }),
    audiobooks: () => audiobookTracker(library, { today: today() }),
    clashes: ({ includeDismissed = false } = {}) => findClashes(library, { today: today(), includeDismissed, locale }),
    dismissClash: ({ key, reason }) => (dismissClash(library, key, reason), true),
    restoreClash: ({ key }) => restoreClash(library, key),

    // ---- Books ----
    books: () => {
      const series = new Map(library.list('series').map((s) => [s.id, s]));
      const pens = new Map(library.list('pen_names').map((p) => [p.id, p]));
      const clashes = findClashes(library, { today: today() });
      const numbered = new Set(library.list('isbns').map((i) => i.edition_id).filter(Boolean));
      return library.list('books').map((book) => {
        const editions = catalog.editionsOf(book.id);
        // What the book still lacks, on any edition; a book with no edition lacks all of it.
        const needs = [
          ['cover', (e) => e.cover_status === 'final'], ['files', (e) => e.files_status === 'final'],
          ['isbn', (e) => numbered.has(e.id)], ['date', (e) => Boolean(e.release_date)],
        ].filter(([, has]) => !editions.length || !editions.every(has)).map(([key]) => key);
        return {
          ...book,
          needs,
          series_name: series.get(book.series_id)?.name ?? null,
          pen_name: pens.get(book.pen_name_id)?.name ?? null,
          formats: editions.map((e) => e.format),
          clash_count: clashes.filter((c) => c.book_id === book.id).length,
        };
      }).sort((a, b) => (a.series_name ?? '￿').localeCompare(b.series_name ?? '￿')
        || Number(a.series_number ?? Infinity) - Number(b.series_number ?? Infinity) || a.title.localeCompare(b.title));
    },
    saveBook: (fields) => catalog.saveBook(fields),
    savedViews: () => views.list(),
    acceptFinished: (args) => {
      if (!made) throw new CatalogError("That one isn't waiting any more.");
      return library.during('RT Press', () => acceptFinished(library, catalog, made, args));
    },
    dismissFinished: ({ id }) => (made?.remove(id), true),
    saveView: (fields) => ({ id: views.save(fields).id }),
    removeView: ({ id }) => (views.remove(id), true),
    findRecords: () => findRecords(library, { describeEdition: (id) => catalog.describeEdition(id) }),
    removeBook: ({ id }) => (trash.removeBook(id), true),
    bookHistory: ({ id }) => bookHistory(library, catalog, id),
    undoChange: ({ seq }) => undoChange(library, catalog, seq),
    book: ({ id }) => {
      const book = library.get('books', id);
      if (!book) throw new CatalogError("That book isn't in your library.");
      const editions = catalog.editionsOf(id).map((edition) => ({
        ...edition,
        isbns: catalog.isbnsOf(edition.id).map((isbn) => ({ ...isbn, shown: displayIsbn(isbn.isbn, isbn.typed), store_name: storeName(isbn.store_id) })),
        recordings: catalog.recordingsOf(edition.id).map((r) => ({ ...r, exclusive_store_name: storeName(r.exclusive_store_id) })),
        // Which places each service can send this format to, for the choices on a listing (#56).
        channels: Object.fromEntries(Object.keys(ROUTES).map((storeId) => [storeId, routeFor(storeId, edition.format)])
          .filter(([, route]) => route && !route.automatic).map(([storeId, route]) => [storeId, route.places.map((id) => ({ id, name: placeName(id) }))])),
        credits: catalog.creditsOf(edition.id).map((credit) => ({ ...credit, person_name: named('people')(credit.person_id) ?? 'Someone', role_label: roleLabel(credit.role) })),
        listings: catalog.listingsOf(edition.id).map((listing) => ({
          ...listing,
          credit_ids: catalog.creditsShownOn(listing.id),
          store_name: storeName(listing.store_id),
          via_name: storeName(listing.via_store_id),
          prices: priceRows(listing.id),
        })),
      }));
      return {
        book,
        series_name: named('series')(book.series_id),
        pen_name: named('pen_names')(book.pen_name_id),
        editions,
        grid: storeGrid(library, id, options()),
      };
    },

    // ---- Editions, ISBNs, recordings, listings and prices ----
    saveEdition: ({ upload_files: _ignored, ...fields } = {}) => catalog.saveEdition(fields),
    removeEdition: ({ id }) => (trash.removeEdition(id), true),
    addIsbn: (fields) => catalog.addIsbn(fields),
    saveIsbn: (fields) => catalog.saveIsbn(fields),
    removeIsbn: ({ id }) => catalog.removeIsbn(id),
    assignIsbn: ({ isbnId, editionId }) => catalog.assignIsbn(isbnId, editionId),
    editionChoices: () => library.list('editions').map((edition) => ({ id: edition.id, format: edition.format, label: catalog.describeEdition(edition.id) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    isbnRegister: () => library.list('isbns').map((isbn) => ({
      ...isbn, shown: displayIsbn(isbn.isbn, isbn.typed), store_name: storeName(isbn.store_id),
      edition: isbn.edition_id ? catalog.describeEdition(isbn.edition_id) : null,
    })),
    saveRecording: (fields) => catalog.saveRecording(fields),
    saveListing: (fields) => catalog.saveListing(fields),
    removeListing: ({ id }) => (trash.removeListing(id), true),
    setPrice: (fields) => {
      const row = catalog.setPrice(fields);
      return { id: row.id };
    },

    // ---- Credits: the people on an edition, and which credits each store shows ----
    saveCredit: (fields) => catalog.saveCredit(fields),
    removeCredit: ({ id }) => (catalog.removeCredit(id), true),
    setListingCredits: ({ listingId, creditIds }) => (catalog.setListingCredits(listingId, creditIds), true),

    // ---- The Trash: what was removed waits 30 days ----
    trash: () => trash.list(),
    restoreTrash: ({ id }) => trash.restore(id),
    deleteTrash: ({ id }) => (trash.deleteForever(id), true),
    emptyTrash: () => trash.empty(),

    // ---- Sales reports. Reading a file happens in the main process (importer.preview), so the window never holds one. ----
    acceptReport: ({ previewId, knowingMismatch }) => importer.accept({ previewId, knowingMismatch }),
    reviewReport: ({ previewId, payees, dateOrder }) => importer.review({ previewId, payees, dateOrder }),
    undoReport: ({ id }) => importer.undo({ id }),
    columnsFor: (args) => importer.columnsFor(args),
    previewColumns: (args) => importer.previewColumns(args),
    layouts: () => importer.layouts(),
    removeLayout: ({ id }) => importer.removeLayout({ id }),
    imports: () => importer.reports(),
    readers: () => importer.readers(),
    needsMatching: () => {
      const books = library.list('books');
      const editions = library.list('editions');
      return importer.needsMatching().map((item) => {
        const format = saleFormat(item);
        return { ...item, format, ...suggestEditions(item, format, books, editions) };
      });
    },
    bookChoices: () => library.list('books').map((book) => ({ id: book.id, title: book.title || 'Untitled', formats: catalog.editionsOf(book.id).map((e) => e.format) }))
      .sort((a, b) => a.title.localeCompare(b.title)),
    matchItem: ({ storeId, storeItem, title, author, kind, editionId }) => importer.matchItem({ storeId, storeItem, title, author, kind, editionId }),
    earnings: () => importer.earnedVsPaid(),
    royalties: ({ by, from, to } = {}) => royalties(library, { by, from, to, locale }),

    // ---- The royalty and pricing calculator. The cards that ship are data in the app; the cards of your own live in the library. ----
    rateCards: ({ date } = {}) => calculator.cards({ date }),
    earn: (args) => calculator.earn(args),
    priceFor: (args) => calculator.target(args),
    // Each edition with what the calculator can fill in from it: pages, trim and the prices in force today.
    calculatorEditions: () => {
      const listings = library.list('listings');
      return library.list('editions').map((edition) => ({
        id: edition.id, format: edition.format, label: catalog.describeEdition(edition.id),
        pages: edition.page_count ?? null, trim: edition.trim_size, paper: edition.paper,
        prices: listings.filter((l) => l.edition_id === edition.id).flatMap((l) => priceRows(l.id).map((p) => ({ storeId: l.store_id, currency: p.currency, amount: p.amount }))),
      })).sort((x, y) => x.label.localeCompare(y.label));
    },
    saveRateCard: (fields) => calculator.saveOwnCard(fields),
    removeRateCard: ({ id }) => (calculator.removeOwnCard(id), true),

    // ---- Bringing books in from a spreadsheet. The file is chosen and read in the main process (booksImporter.open). ----
    planBooksImport: (args) => booksImporter.plan(args),
    acceptBooksImport: (args) => library.during('file import', () => booksImporter.accept(args)),
    undoBooksImport: ({ id }) => booksImporter.undo({ id }),
    booksImports: () => booksImporter.history(),

    // ---- Accounts: the services the business uses, what they cost and when they renew. No passwords. ----
    accounts: () => {
      const list = accounts.list(options());
      return {
        accounts: list,
        yearly: accounts.yearly({ locale }),
        stores: catalog.stores().map(({ id, name }) => ({ id, name })),
        kinds: KINDS,
        statuses: STATUSES,
        priorities: PRIORITIES,
        periods: PERIODS,
        // The currency a new account starts with: the one used most among the others.
        currency: mostUsed(list.map((a) => a.currency).filter(Boolean)) ?? 'USD',
      };
    },
    saveAccount: (fields) => ({ id: accounts.save(fields).id }),
    removeAccount: ({ id }) => (trash.removeAccount(id), true),

    // ---- Costs and profit. ----
    profit: ({ year = null, split = 'none' } = {}) => {
      const list = costs.list({ locale });
      const title = (b) => b.title || 'Untitled';
      return {
        profit: costs.profit({ year, split, locale }),
        costs: list,
        bookChoices: library.list('books').map((b) => ({ id: b.id, title: title(b) })).sort((a, b) => a.title.localeCompare(b.title)),
        seriesChoices: library.list('series').map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
        costCategories: COST_CATEGORIES,
        incomeCategories: INCOME_CATEGORIES,
        splits: SPLITS,
        readThrough: readThrough(library),
        today: options().today,
        currency: mostUsed(list.map((c) => c.currency)) ?? 'USD',
      };
    },
    // A receipt is attached only through the file chooser (see main.js), never by a path the page sends.
    saveCost: ({ receipt: _ignored, ...fields } = {}) => ({ id: costs.save(fields, options()).id }),
    removeCost: ({ id }) => (trash.removeCost(id), true),

    // ---- Direct sales: events, sales and copies. ----
    selling: () => {
      const view = selling.view({ locale });
      return {
        ...view,
        paidBy: PAID_BY,
        copyKinds: COPY_KINDS,
        today: options().today,
        currency: mostUsed([...view.sales, ...view.moves, ...view.events].map((r) => r.currency).filter(Boolean)) ?? 'USD',
      };
    },
    // A file of sales is chosen and read in the main process (salesImporter.open), as a file of books is.
    planSalesImport: (args) => salesImporter.plan(args, salesContext()),
    acceptSalesImport: (args) => library.during('file import', () => salesImporter.accept(args, salesContext())),
    undoSalesImport: ({ id }) => salesImporter.undo({ id }),
    salesImports: () => salesImporter.history(),
    saveEvent: (fields) => ({ id: selling.saveEvent(fields, options()).id }),
    saveSale: (fields) => ({ id: selling.saveSale(fields, options()).id }),
    saveCopies: (fields) => ({ id: selling.saveCopies(fields, options()).id }),
    removeEvent: ({ id }) => (trash.removeEvent(id), true),
    removeSale: ({ id }) => (trash.removeSale(id), true),
    removeCopies: ({ id }) => (trash.removeCopies(id), true),

    // ---- Launch plans and listing kits. ----
    launches: () => ({
      launches: launches.list(options()),
      books: library.list('books').map((b) => ({ id: b.id, title: b.title || 'Untitled' })).sort((a, b) => a.title.localeCompare(b.title)),
      kinds: TASK_KINDS,
      rules: launches.rules(),
    }),
    saveLaunch: (fields) => ({ id: launches.save(fields, options()).id }),
    saveLaunchTask: (fields) => ({ id: launches.saveTask(fields, options()).id }),
    saveLaunchRules: (fields) => ({ id: launches.saveRules(fields).id }),
    keepLaunchTemplate: ({ id }) => launches.keepAsTemplate(id),
    removeLaunch: ({ id }) => (trash.removeLaunch(id), true),
    removeLaunchTask: ({ id }) => (trash.removeLaunchTask(id), true),
    listingKit: ({ book_id }) => kit.view(book_id),
    saveListingText: (fields) => ({ id: kit.save(fields).id }),
    saveStoreLimits: (fields) => ({ id: kit.saveLimits(fields).id }),
    addListingCheck: (fields) => ({ id: kit.addCheck(fields).id }),
    addStarterChecks: ({ store_id }) => kit.addStarterChecks(store_id),
    tickListing: (fields) => (kit.tick(fields, options()), true),
    removeListingCheck: ({ id }) => (trash.removeListingCheck(id), true),

    // ---- Campaigns, results and audience. ----
    promotion: () => {
      const campaigns = promotion.campaigns(options());
      return {
        campaigns,
        audience: promotion.audience(),
        measures: promotion.measureChoices(),
        channels: CHANNELS,
        spendFields: SPEND_FIELDS.map(({ key, label, required }) => ({ key, label, required: Boolean(required) })),
        countFields: COUNT_FIELDS.map(({ key, label, required }) => ({ key, label, required: Boolean(required) })),
        books: library.list('books').map((b) => ({ id: b.id, title: b.title || 'Untitled' })).sort((a, b) => a.title.localeCompare(b.title)),
        today: options().today,
        currency: mostUsed(campaigns.map((c) => c.currency).filter(Boolean)) ?? 'USD',
      };
    },
    saveCampaign: (fields) => ({ id: promotion.saveCampaign(fields).id }),
    saveSpend: (fields) => ({ id: promotion.saveSpend(fields).id }),
    saveCount: (fields) => ({ id: promotion.saveCount(fields).id }),
    removeCampaign: ({ id }) => (trash.removeCampaign(id), true),
    removeSpend: ({ id }) => (trash.removeSpend(id), true),
    removeSpendFile: ({ campaign_id, file_name }) => (trash.removeSpendFile(campaign_id, file_name), true),
    removeCount: ({ id }) => (trash.removeCount(id), true),
    promotionHeadings: (args) => promotion.headingsAt(args),
    readSpend: (args) => promotion.readSpend(args, options()),
    bringInSpend: (args) => promotion.readSpend(args, { ...options(), save: true }),
    readCounts: (args) => promotion.readCounts(args),
    bringInCounts: (args) => promotion.readCounts(args, { save: true }),

    // ---- The business checklist. ----
    checklist: () => {
      const jobs = checklist.list(options());
      return {
        jobs,
        totals: checklist.totals({ locale }),
        starterMissing: checklist.missing().length,
        phases: PHASES,
        statuses: JOB_STATUSES,
        currency: mostUsed([...jobs, ...accounts.list(options())].map((r) => r.currency).filter(Boolean)) ?? 'USD',
      };
    },
    saveJob: (fields) => ({ id: checklist.save(fields, options()).id }),
    addStarterJobs: () => checklist.addTemplate(),
    removeJob: ({ id }) => (trash.removeJob(id), true),

    // ---- Names and stores ----
    names: () => ({
      series: library.list('series'),
      penNames: library.list('pen_names'),
      publishers: library.list('publisher_names'),
      people: library.list('people').map((person) => ({
        ...person,
        credits: library.db.prepare('SELECT edition_id, role FROM credits WHERE person_id = ? ORDER BY created_at, rowid').all(person.id)
          .map((c) => ({ edition: catalog.describeEdition(c.edition_id), role: roleLabel(c.role) })),
      })).sort((a, b) => a.name.localeCompare(b.name)),
      roles: ROLES.map(([value, label]) => ({ value, label })),
      stores: catalog.stores().map((store) => ({ ...store, built_in: BUILT_IN_STORES.some(([id]) => id === store.id) })),
      reach: reachOf(library),
    }),
    saveSeries: (fields) => catalog.saveSeries(fields),
    savePenName: (fields) => catalog.savePenName(fields),
    savePublisherName: (fields) => catalog.savePublisherName(fields),
    savePerson: (fields) => catalog.savePerson(fields),
    removePerson: ({ id }) => (catalog.removePerson(id), true),
    saveStore: (fields) => catalog.saveStore(fields),
    removeStore: ({ id }) => catalog.removeStore(id) ?? true,
    drafts: () => library.drafts(),
    keepDraft: (draft) => library.keepDraft(draft),
    dropDraft: ({ key }) => library.dropDraft(key),
  };

  // What reading a file of sales needs to know beyond the file: today, the usual currency and how to write money.
  function salesContext() {
    return { today: options().today, currency: mostUsed(library.list('direct_sales').map((s) => s.currency)) ?? 'USD', locale };
  }

  const allowed = new Set(Object.keys(calls));

  // The one entry point. A problem the person can fix comes back in plain words; anything else is logged and answered
  // in general terms, so the window never shows a database error or a path.
  function call(name, args = {}) {
    if (typeof name !== 'string' || !allowed.has(name)) return { ok: false, message: 'The app was asked to do something it does not do.' };
    try {
      return { ok: true, value: JSON.parse(JSON.stringify(calls[name](args ?? {}), (_k, v) => (typeof v === 'bigint' ? v.toString() : v))) };
    } catch (error) {
      if (FRIENDLY.some((type) => error instanceof type)) return { ok: false, message: error.message };
      console.error(`[${name}]`, error);
      return { ok: false, message: 'Something went wrong, and nothing was changed.' };
    }
  }

  return { call, names: [...allowed], importer, booksImporter, salesImporter, promotion, trash };
}

module.exports = { createApi };
