'use strict';
// Tables change in numbered steps, and a step that has shipped never changes. Add a new one instead.
// Storage rules from docs/design/data-model.md: every record has a permanent random ID, every change is logged, and a
// removal leaves a marker for 90 days, because sync can't be added to a database that didn't record these.
// Money is stored as a whole number of the smallest unit (TEXT, since it may not fit a float) beside its currency.

// The record tables and the columns a caller may set. Nothing outside this list ever reaches SQL as a name.
const TABLES = {
  publisher_names: ['name', 'from_date', 'to_date', 'notes'],
  pen_names: ['name', 'notes'],
  series: ['name', 'pen_name_id', 'notes'],
  books: ['title', 'subtitle', 'series_id', 'series_number', 'pen_name_id', 'business_status', 'story_link', 'notes', 'description', 'keywords', 'categories'],
  stores: ['name', 'kind', 'active', 'notes'],
  editions: [
    'book_id', 'format', 'label', 'page_count', 'trim_size', 'paper', 'length_minutes', 'cover_status', 'files_status', 'upload_files',
    'release_date', 'publisher_name_id', 'notes',
  ],
  isbns: ['isbn', 'issuer', 'store_id', 'edition_id', 'notes', 'typed'],
  recordings: [
    'edition_id', 'voice', 'read_by', 'permission_note', 'rights_holder', 'exclusive', 'exclusive_store_id', 'exclusive_until',
    'royalty_share', 'contract_note', 'replacing', 'replaced_by_id', 'replaced_on', 'length_minutes', 'finished_on',
    'studio_project', 'notes',
  ],
  listings: [
    'edition_id', 'store_id', 'store_item_id', 'url', 'status', 'publisher_shown', 'route', 'via_store_id', 'program',
    'program_exclusive', 'program_from', 'program_until', 'isbn_id', 'recording_id', 'release_date', 'credits_recorded', 'notes', 'reaches',
  ],
  prices: ['listing_id', 'marketplace', 'currency', 'amount', 'from_date', 'notes'],
  dismissed_clashes: ['clash_key', 'reason'],
  report_files: ['store_id', 'kind', 'file_name', 'fingerprint', 'period_start', 'period_end', 'status', 'rows_in_file', 'counts',
    'accounting', 'problems', 'mismatch_accepted', 'original', 'replaced'],
  sale_lines: ['report_id', 'fingerprint', 'store_id', 'store_item', 'title', 'author', 'marketplace', 'period', 'royalty_date',
    'royalty_type', 'transaction_type', 'units_sold', 'units_refunded', 'net_units', 'currency', 'list_price', 'offer_price',
    'delivery_cost', 'royalty', 'estimate', 'edition_id', 'listing_id', 'payee', 'paid', 'self_purchase', 'converted', 'converted_currency', 'price_currency'],
  pages_read: ['report_id', 'fingerprint', 'store_id', 'store_item', 'title', 'marketplace', 'read_date', 'period', 'pages', 'edition_id'],
  order_counts: ['report_id', 'fingerprint', 'store_id', 'store_item', 'title', 'marketplace', 'kind', 'order_date', 'period',
    'paid_units', 'free_units', 'edition_id'],
  payments: ['report_id', 'fingerprint', 'store_id', 'marketplace', 'period_start', 'period_end', 'payment_number', 'detail',
    'paid_date', 'method', 'earned_currency', 'accrued', 'tax_withheld', 'adjustments', 'net', 'source', 'fx_rate',
    'payout_currency', 'payout', 'status'],
  item_matches: ['store_id', 'store_item', 'edition_id'],
  catalog_imports: ['kind', 'file_name', 'status', 'counts', 'created'],
  trash_items: ['kind', 'label', 'payload'],
  people: ['name', 'notes'],
  credits: ['edition_id', 'person_id', 'role', 'notes'],
  listing_credits: ['listing_id', 'credit_id'],
  own_rate_cards: ['name', 'based_on', 'based_on_version', 'store_id', 'format', 'channel', 'currency', 'applies_from', 'applies_until',
    'options', 'delivery', 'notes'],
  report_layouts: ['name', 'store_id', 'sheet', 'headers', 'columns', 'options'],
  accounts: ['name', 'kind', 'purpose', 'store_id', 'login_email', 'account_number', 'plan', 'status', 'priority', 'cost', 'currency',
    'period', 'renews_on', 'notes'],
  jobs: ['title', 'phase', 'status', 'due_on', 'done_on', 'cost', 'currency', 'waits_on', 'position', 'notes'],
  costs: ['kind', 'category', 'spent_on', 'amount', 'currency', 'book_id', 'series_id', 'description', 'receipt'],
  launches: ['book_id', 'release_on', 'notes'],
  launch_tasks: ['launch_id', 'title', 'kind', 'days_before', 'done_on', 'position'],
  launch_rules: ['series_gap_days', 'any_gap_days'],
  campaigns: ['name', 'channel', 'book_id', 'starts_on', 'ends_on', 'amount', 'currency', 'notes'],
  ad_spend: ['campaign_id', 'spent_on', 'amount', 'currency', 'clicks', 'views', 'file_name', 'fingerprint'],
  audience_counts: ['measure', 'counted_on', 'total'],
  saved_views: ['name', 'filter'],
  store_copy: ['book_id', 'store_id', 'description', 'keywords', 'categories'],
  store_limits: ['store_id', 'description_chars', 'keywords_count', 'keyword_chars', 'keywords_chars', 'categories_count'],
  listing_checks: ['store_id', 'title', 'position'],
  listing_ticks: ['check_id', 'edition_id', 'done_on'],
  events: ['name', 'held_on', 'place', 'amount', 'currency', 'notes'],
  direct_sales: ['sold_on', 'edition_id', 'units', 'amount', 'currency', 'paid_by', 'event_id', 'notes'],
  copy_moves: ['kind', 'moved_on', 'edition_id', 'units', 'amount', 'currency', 'notes'],
};

// The stores every library starts with. Their IDs are fixed, so two computers that each made a new library agree on
// them. They are ordinary records: rename one, switch it off, or add your own store beside them.
const BUILT_IN_STORES = [
  ['store-kdp', 'Amazon KDP', 'store'],
  ['store-bn-press', 'Barnes & Noble Press', 'store'],
  ['store-acx', 'ACX', 'audio'],
  ['store-google-play-books', 'Google Play Books', 'store'],
  ['store-ingramspark', 'IngramSpark', 'distributor'],
  ['store-draft2digital', 'Draft2Digital', 'distributor'],
  ['store-kobo', 'Kobo', 'store'],
  ['store-apple-books', 'Apple Books', 'store'],
  ['store-lulu', 'Lulu', 'store'],
];
const BUILT_IN_AT = '2026-11-18T00:00:00.000Z';

const STEPS = [
  {
    version: 1,
    up(db) {
      db.exec(`
        CREATE TABLE meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE TABLE changes (
          seq INTEGER PRIMARY KEY AUTOINCREMENT,
          record_table TEXT NOT NULL,
          record_id TEXT NOT NULL,
          op TEXT NOT NULL CHECK (op IN ('put', 'remove')),
          fields TEXT NOT NULL,
          device_id TEXT NOT NULL,
          at TEXT NOT NULL
        );
        CREATE INDEX changes_by_record ON changes (record_table, record_id, seq);

        CREATE TABLE removals (
          record_table TEXT NOT NULL,
          record_id TEXT NOT NULL,
          removed_at TEXT NOT NULL,
          device_id TEXT NOT NULL,
          PRIMARY KEY (record_table, record_id)
        );

        CREATE TABLE publisher_names (
          id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', from_date TEXT, to_date TEXT, notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE TABLE pen_names (
          id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE TABLE series (
          id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', pen_name_id TEXT, notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE TABLE books (
          id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', subtitle TEXT NOT NULL DEFAULT '', series_id TEXT,
          series_number TEXT, pen_name_id TEXT,
          business_status TEXT NOT NULL DEFAULT 'planned'
            CHECK (business_status IN ('planned', 'in progress', 'live', 'pulled', 'being reworked')),
          story_link TEXT, notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE INDEX books_by_series ON books (series_id, series_number);
      `);
    },
  },
  {
    version: 2,
    up(db) {
      db.exec(`
        CREATE TABLE stores (
          id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '',
          kind TEXT NOT NULL DEFAULT 'store' CHECK (kind IN ('store', 'distributor', 'audio')),
          active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE TABLE editions (
          id TEXT PRIMARY KEY, book_id TEXT NOT NULL,
          format TEXT NOT NULL CHECK (format IN ('ebook', 'paperback', 'hardcover', 'large print', 'audiobook')),
          label TEXT NOT NULL DEFAULT '',
          page_count INTEGER CHECK (page_count IS NULL OR page_count > 0),
          trim_size TEXT NOT NULL DEFAULT '', paper TEXT NOT NULL DEFAULT '',
          length_minutes INTEGER CHECK (length_minutes IS NULL OR length_minutes > 0),
          cover_status TEXT NOT NULL DEFAULT 'not started' CHECK (cover_status IN ('not started', 'draft', 'final')),
          files_status TEXT NOT NULL DEFAULT 'not started' CHECK (files_status IN ('not started', 'draft', 'final')),
          release_date TEXT CHECK (release_date IS NULL OR release_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
          publisher_name_id TEXT, notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE INDEX editions_by_book ON editions (book_id, format);
        CREATE TABLE isbns (
          id TEXT PRIMARY KEY,
          isbn TEXT NOT NULL CHECK (length(isbn) > 0),
          issuer TEXT NOT NULL DEFAULT 'bought' CHECK (issuer IN ('bought', 'store', 'given')),
          store_id TEXT, edition_id TEXT, notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE UNIQUE INDEX isbns_one_each ON isbns (isbn);
        CREATE INDEX isbns_by_edition ON isbns (edition_id);
      `);
      const add = db.prepare(
        "INSERT INTO stores (id, name, kind, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, 'built-in')",
      );
      for (const [id, name, kind] of BUILT_IN_STORES) add.run(id, name, kind, BUILT_IN_AT, BUILT_IN_AT);
    },
  },
  {
    version: 3,
    up(db) {
      const date = (column) => `${column} TEXT CHECK (${column} IS NULL OR ${column} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')`;
      db.exec(`
        CREATE TABLE recordings (
          id TEXT PRIMARY KEY, edition_id TEXT NOT NULL,
          voice TEXT NOT NULL DEFAULT 'human' CHECK (voice IN ('human', 'synthesized', 'cloned')),
          read_by TEXT NOT NULL DEFAULT '', permission_note TEXT NOT NULL DEFAULT '', rights_holder TEXT NOT NULL DEFAULT '',
          exclusive INTEGER NOT NULL DEFAULT 0 CHECK (exclusive IN (0, 1)),
          exclusive_store_id TEXT, ${date('exclusive_until')},
          royalty_share INTEGER NOT NULL DEFAULT 0 CHECK (royalty_share IN (0, 1)),
          contract_note TEXT NOT NULL DEFAULT '',
          replacing TEXT NOT NULL DEFAULT 'keep' CHECK (replacing IN ('keep', 'waiting')),
          replaced_by_id TEXT, ${date('replaced_on')},
          length_minutes INTEGER CHECK (length_minutes IS NULL OR length_minutes > 0),
          ${date('finished_on')}, studio_project TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE INDEX recordings_by_edition ON recordings (edition_id);

        CREATE TABLE listings (
          id TEXT PRIMARY KEY, edition_id TEXT NOT NULL, store_id TEXT NOT NULL,
          store_item_id TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'pre-order', 'live', 'pulled')),
          publisher_shown TEXT NOT NULL DEFAULT '',
          route TEXT NOT NULL DEFAULT 'direct' CHECK (route IN ('direct', 'distributor')),
          via_store_id TEXT, program TEXT NOT NULL DEFAULT '',
          program_exclusive INTEGER NOT NULL DEFAULT 0 CHECK (program_exclusive IN (0, 1)),
          ${date('program_from')}, ${date('program_until')},
          isbn_id TEXT, recording_id TEXT, ${date('release_date')}, notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE UNIQUE INDEX listings_one_each ON listings (edition_id, store_id, route);
        CREATE INDEX listings_by_store ON listings (store_id);

        CREATE TABLE prices (
          id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, marketplace TEXT NOT NULL CHECK (length(marketplace) > 0),
          currency TEXT NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
          amount TEXT NOT NULL CHECK (amount GLOB '[0-9]*' AND amount NOT GLOB '*[^0-9]*'),
          from_date TEXT NOT NULL CHECK (from_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE UNIQUE INDEX prices_one_per_day ON prices (listing_id, marketplace, from_date);
      `);
    },
  },
  {
    version: 4,
    up(db) {
      db.exec(`
        CREATE TABLE dismissed_clashes (
          id TEXT PRIMARY KEY, clash_key TEXT NOT NULL CHECK (length(clash_key) > 0),
          reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE UNIQUE INDEX dismissed_clashes_one_each ON dismissed_clashes (clash_key);
      `);
    },
  },
  {
    version: 5,
    up(db) {
      const date = (column) => `${column} TEXT CHECK (${column} IS NULL OR ${column} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')`;
      const month = (column) => `${column} TEXT NOT NULL CHECK (${column} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]')`;
      // An amount that can be negative (a refund): whole units of the smallest denomination, as text.
      const signed = (column, extra = 'NOT NULL') => `${column} TEXT ${extra} CHECK (${column} IS NULL OR (length(${column}) > 0 AND ${column} NOT GLOB '*[^0-9-]*' AND ${column} NOT GLOB '*?-*'))`;
      const stamps = 'created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL';
      db.exec(`
        CREATE TABLE report_files (
          id TEXT PRIMARY KEY, store_id TEXT NOT NULL, kind TEXT NOT NULL, file_name TEXT NOT NULL DEFAULT '',
          fingerprint TEXT NOT NULL, ${date('period_start')}, ${date('period_end')},
          status TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted', 'undone')),
          rows_in_file INTEGER NOT NULL, counts TEXT NOT NULL DEFAULT '{}', accounting TEXT NOT NULL DEFAULT '[]',
          problems TEXT NOT NULL DEFAULT '[]', mismatch_accepted INTEGER NOT NULL DEFAULT 0 CHECK (mismatch_accepted IN (0, 1)),
          original BLOB, ${stamps}
        );
        CREATE UNIQUE INDEX report_files_one_live ON report_files (fingerprint) WHERE status = 'accepted';

        CREATE TABLE sale_lines (
          id TEXT PRIMARY KEY, report_id TEXT NOT NULL, fingerprint TEXT NOT NULL, store_id TEXT NOT NULL,
          store_item TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', author TEXT NOT NULL DEFAULT '',
          marketplace TEXT NOT NULL DEFAULT '', ${month('period')}, royalty_date TEXT NOT NULL DEFAULT '',
          royalty_type TEXT NOT NULL DEFAULT '', transaction_type TEXT NOT NULL DEFAULT '',
          units_sold INTEGER NOT NULL DEFAULT 0, units_refunded INTEGER NOT NULL DEFAULT 0, net_units INTEGER NOT NULL DEFAULT 0,
          currency TEXT NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
          ${signed('list_price', '')}, ${signed('offer_price', '')}, ${signed('delivery_cost', '')}, ${signed('royalty')},
          estimate INTEGER NOT NULL DEFAULT 1 CHECK (estimate IN (0, 1)), edition_id TEXT, listing_id TEXT, ${stamps}
        );
        CREATE UNIQUE INDEX sale_lines_one_each ON sale_lines (fingerprint);
        CREATE INDEX sale_lines_by_report ON sale_lines (report_id);
        CREATE INDEX sale_lines_by_edition ON sale_lines (edition_id);
        CREATE INDEX sale_lines_by_item ON sale_lines (store_id, store_item);

        CREATE TABLE pages_read (
          id TEXT PRIMARY KEY, report_id TEXT NOT NULL, fingerprint TEXT NOT NULL, store_id TEXT NOT NULL,
          store_item TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', marketplace TEXT NOT NULL DEFAULT '',
          read_date TEXT NOT NULL DEFAULT '', ${month('period')}, pages INTEGER NOT NULL DEFAULT 0, edition_id TEXT, ${stamps}
        );
        CREATE UNIQUE INDEX pages_read_one_each ON pages_read (fingerprint);
        CREATE INDEX pages_read_by_report ON pages_read (report_id);

        CREATE TABLE order_counts (
          id TEXT PRIMARY KEY, report_id TEXT NOT NULL, fingerprint TEXT NOT NULL, store_id TEXT NOT NULL,
          store_item TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', marketplace TEXT NOT NULL DEFAULT '',
          kind TEXT NOT NULL CHECK (kind IN ('processed', 'placed')), order_date TEXT NOT NULL DEFAULT '', ${month('period')},
          paid_units INTEGER NOT NULL DEFAULT 0, free_units INTEGER NOT NULL DEFAULT 0, edition_id TEXT, ${stamps}
        );
        CREATE UNIQUE INDEX order_counts_one_each ON order_counts (fingerprint);
        CREATE INDEX order_counts_by_report ON order_counts (report_id);

        CREATE TABLE payments (
          id TEXT PRIMARY KEY, report_id TEXT NOT NULL, fingerprint TEXT NOT NULL, store_id TEXT NOT NULL,
          marketplace TEXT NOT NULL DEFAULT '', ${date('period_start')}, ${date('period_end')},
          payment_number TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '', paid_date TEXT NOT NULL DEFAULT '',
          method TEXT NOT NULL DEFAULT '', earned_currency TEXT CHECK (earned_currency IS NULL OR earned_currency GLOB '[A-Z][A-Z][A-Z]'),
          ${signed('accrued', '')}, ${signed('tax_withheld', '')}, ${signed('adjustments', '')}, ${signed('net', '')},
          source TEXT NOT NULL DEFAULT '', fx_rate TEXT NOT NULL DEFAULT '',
          payout_currency TEXT CHECK (payout_currency IS NULL OR payout_currency GLOB '[A-Z][A-Z][A-Z]'), ${signed('payout', '')},
          status TEXT NOT NULL DEFAULT '', ${stamps}
        );
        CREATE UNIQUE INDEX payments_one_each ON payments (fingerprint);
        CREATE INDEX payments_by_report ON payments (report_id);

        CREATE TABLE item_matches (
          id TEXT PRIMARY KEY, store_id TEXT NOT NULL, store_item TEXT NOT NULL CHECK (length(store_item) > 0),
          edition_id TEXT NOT NULL, ${stamps}
        );
        CREATE UNIQUE INDEX item_matches_one_each ON item_matches (store_id, store_item);
      `);
    },
  },
  {
    version: 6,
    up(db) {
      // One row for each time books were brought in from a file, with the id of everything it made, so the whole import can be undone.
      db.exec(`
        CREATE TABLE catalog_imports (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('books-csv')), file_name TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted', 'undone')),
          counts TEXT NOT NULL DEFAULT '{}', created TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 7,
    up(db) {
      // What was removed from the catalog waits here for 30 days: a whole copy of the records, so putting them back is exact.
      // The time it was removed is the row's own created_at.
      db.exec(`
        CREATE TABLE trash_items (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('book', 'edition', 'listing')), label TEXT NOT NULL DEFAULT '',
          payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 8,
    up(db) {
      // The people who work on a book (an editor, an artist, a narrator), credited on an edition in a role. A listing can also say
      // which of those credits its store shows, and whether that has been written down at all, so a store that was never looked at
      // isn't taken to show nothing.
      db.exec(`
        CREATE TABLE people (
          id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE TABLE credits (
          id TEXT PRIMARY KEY, edition_id TEXT NOT NULL, person_id TEXT NOT NULL, role TEXT NOT NULL CHECK (length(role) > 0),
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE UNIQUE INDEX credits_one_each ON credits (edition_id, person_id, role);
        CREATE INDEX credits_by_person ON credits (person_id);
        CREATE TABLE listing_credits (
          id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, credit_id TEXT NOT NULL,
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE UNIQUE INDEX listing_credits_one_each ON listing_credits (listing_id, credit_id);
        CREATE INDEX listing_credits_by_credit ON listing_credits (credit_id);
        ALTER TABLE listings ADD COLUMN credits_recorded INTEGER NOT NULL DEFAULT 0 CHECK (credits_recorded IN (0, 1));
      `);
    },
  },
  {
    version: 9,
    up(db) {
      const date = (column) => `${column} TEXT CHECK (${column} IS NULL OR ${column} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')`;
      // Rates you've entered or changed yourself. The cards that ship with the app are data in the app, never in here, so an
      // update to them can't overwrite anything of yours.
      db.exec(`
        CREATE TABLE own_rate_cards (
          id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', based_on TEXT, based_on_version INTEGER,
          store_id TEXT NOT NULL, format TEXT NOT NULL CHECK (length(format) > 0), channel TEXT NOT NULL DEFAULT '',
          currency TEXT NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'), ${date('applies_from')}, ${date('applies_until')},
          options TEXT NOT NULL, delivery TEXT, notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE INDEX own_rate_cards_by_store ON own_rate_cards (store_id, format);
      `);
    },
  },
  {
    version: 10,
    up(db) {
      // The columns you matched for a store's report, kept by their headings so the next file from that store is read the same way, and so a
      // file whose headings no longer fit can be told apart from one that does.
      db.exec(`
        CREATE TABLE report_layouts (
          id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', store_id TEXT NOT NULL, sheet TEXT NOT NULL DEFAULT '',
          headers TEXT NOT NULL, columns TEXT NOT NULL, options TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        CREATE INDEX report_layouts_by_store ON report_layouts (store_id);
      `);
    },
  },
  {
    version: 11,
    up(db) {
      // For a report that repeats a sale for each payee, and that says line by line what has been paid (Lulu's). Whether a figure is an
      // estimate or settled is already `estimate`. `paid` is only set when the sales report itself says the line was paid. `converted` is what
      // the store turns the line into in the currency it pays in: its estimate until the line is paid. A batch keeps what the rows it
      // updated said before, so it can be undone.
      db.exec(`
        ALTER TABLE sale_lines ADD COLUMN payee TEXT NOT NULL DEFAULT '';
        ALTER TABLE sale_lines ADD COLUMN paid INTEGER NOT NULL DEFAULT 0 CHECK (paid IN (0, 1));
        ALTER TABLE sale_lines ADD COLUMN self_purchase INTEGER NOT NULL DEFAULT 0 CHECK (self_purchase IN (0, 1));
        ALTER TABLE sale_lines ADD COLUMN converted TEXT CHECK (converted IS NULL OR (length(converted) > 0 AND converted NOT GLOB '*[^0-9-]*' AND converted NOT GLOB '*?-*'));
        ALTER TABLE sale_lines ADD COLUMN converted_currency TEXT CHECK (converted_currency IS NULL OR converted_currency GLOB '[A-Z][A-Z][A-Z]');
        ALTER TABLE report_files ADD COLUMN replaced TEXT NOT NULL DEFAULT '[]';
      `);
    },
  },
  {
    version: 12,
    up(db) {
      // A report with two currencies (B&N Press's) gives the list price in the one a copy was sold in and the royalty in the one you are paid
      // in. `currency` stays the royalty's. This is the list and offer prices' own, and is empty when it is the same.
      db.exec("ALTER TABLE sale_lines ADD COLUMN price_currency TEXT CHECK (price_currency IS NULL OR price_currency GLOB '[A-Z][A-Z][A-Z]');");
    },
  },
  {
    version: 13,
    up(db) {
      // An ISBN as it was typed, hyphens and all. Where the hyphens go can't be worked out without the registration tables,
      // so the ones written on the certificate are kept and shown.
      db.exec("ALTER TABLE isbns ADD COLUMN typed TEXT NOT NULL DEFAULT '';");
    },
  },
  {
    version: 14,
    up(db) {
      // The places the author has switched on at a service for this listing (#56), as ids with commas between.
      db.exec("ALTER TABLE listings ADD COLUMN reaches TEXT NOT NULL DEFAULT '';");
    },
  },
  {
    version: 15,
    up(db) {
      // What a store is told about a book, and where each edition's upload files are (#48), as { kind: path }. The files stay where they are.
      db.exec(`
        ALTER TABLE books ADD COLUMN description TEXT NOT NULL DEFAULT '';
        ALTER TABLE books ADD COLUMN keywords TEXT NOT NULL DEFAULT '';
        ALTER TABLE editions ADD COLUMN upload_files TEXT NOT NULL DEFAULT '{}';
      `);
    },
  },
  {
    version: 16,
    up(db) {
      // The services the business uses. No password or other secret has a column here: those belong to the vault, which is kept apart.
      // The Trash learns to hold an account, which SQLite can only be taught by making its table again with the longer list.
      db.exec(`
        CREATE TABLE accounts (
          id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0),
          kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('store', 'marketing', 'business', 'other')),
          purpose TEXT NOT NULL DEFAULT '', store_id TEXT, login_email TEXT NOT NULL DEFAULT '', account_number TEXT NOT NULL DEFAULT '',
          plan TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'in-use' CHECK (status IN ('in-use', 'to-set-up', 'paused', 'closed')),
          priority TEXT NOT NULL DEFAULT '' CHECK (priority IN ('', 'high', 'medium', 'low')),
          cost TEXT CHECK (cost IS NULL OR (cost GLOB '[0-9]*' AND cost NOT GLOB '*[^0-9]*')),
          currency TEXT CHECK (currency IS NULL OR currency GLOB '[A-Z][A-Z][A-Z]'),
          period TEXT NOT NULL DEFAULT '' CHECK (period IN ('', 'month', 'year', 'once')),
          renews_on TEXT CHECK (renews_on IS NULL OR renews_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );

        CREATE TABLE trash_items_next (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('book', 'edition', 'listing', 'account')), label TEXT NOT NULL DEFAULT '',
          payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        INSERT INTO trash_items_next (rowid, id, kind, label, payload, created_at, updated_at, device_id)
          SELECT rowid, id, kind, label, payload, created_at, updated_at, device_id FROM trash_items;
        DROP TABLE trash_items;
        ALTER TABLE trash_items_next RENAME TO trash_items;
      `);
    },
  },
  {
    version: 17,
    up(db) {
      // The business checklist. The Trash learns to hold a job, again by making its table with the longer list.
      db.exec(`
        CREATE TABLE jobs (
          id TEXT PRIMARY KEY, title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          phase TEXT NOT NULL DEFAULT 'other' CHECK (phase IN ('decide', 'set-up', 'money', 'stores', 'readers', 'other')),
          status TEXT NOT NULL DEFAULT 'to-do' CHECK (status IN ('to-do', 'doing', 'done', 'not-needed')),
          due_on TEXT CHECK (due_on IS NULL OR due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
          done_on TEXT CHECK (done_on IS NULL OR done_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
          cost TEXT CHECK (cost IS NULL OR (cost GLOB '[0-9]*' AND cost NOT GLOB '*[^0-9]*')),
          currency TEXT CHECK (currency IS NULL OR currency GLOB '[A-Z][A-Z][A-Z]'),
          waits_on TEXT NOT NULL DEFAULT '[]', position INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );

        CREATE TABLE trash_items_next (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('book', 'edition', 'listing', 'account', 'job')), label TEXT NOT NULL DEFAULT '',
          payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        INSERT INTO trash_items_next (rowid, id, kind, label, payload, created_at, updated_at, device_id)
          SELECT rowid, id, kind, label, payload, created_at, updated_at, device_id FROM trash_items;
        DROP TABLE trash_items;
        ALTER TABLE trash_items_next RENAME TO trash_items;
      `);
    },
  },
  {
    version: 18,
    up(db) {
      // Costs, and money the sales reports don't show. The Trash learns to hold one.
      db.exec(`
        CREATE TABLE costs (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'cost' CHECK (kind IN ('cost', 'income')), category TEXT NOT NULL DEFAULT 'other',
          spent_on TEXT NOT NULL CHECK (spent_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
          amount TEXT NOT NULL CHECK (amount GLOB '[0-9]*' AND amount NOT GLOB '*[^0-9]*'),
          currency TEXT NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
          book_id TEXT, series_id TEXT, description TEXT NOT NULL DEFAULT '', receipt TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );

        CREATE TABLE trash_items_next (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('book', 'edition', 'listing', 'account', 'job', 'cost')), label TEXT NOT NULL DEFAULT '',
          payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        INSERT INTO trash_items_next (rowid, id, kind, label, payload, created_at, updated_at, device_id)
          SELECT rowid, id, kind, label, payload, created_at, updated_at, device_id FROM trash_items;
        DROP TABLE trash_items;
        ALTER TABLE trash_items_next RENAME TO trash_items;
      `);
    },
  },
  {
    version: 19,
    up(db) {
      // Events, sales the stores don't see, and what happens to printed copies. The Trash learns to hold them.
      const day = (name) => `${name} TEXT NOT NULL CHECK (${name} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')`;
      const amount = (rule) => `amount TEXT ${rule} CHECK (amount IS NULL OR (amount GLOB '[0-9]*' AND amount NOT GLOB '*[^0-9]*')),
          currency TEXT ${rule} CHECK (currency IS NULL OR currency GLOB '[A-Z][A-Z][A-Z]')`;
      const stamps = 'created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL';
      db.exec(`
        CREATE TABLE events (
          id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0), ${day('held_on')}, place TEXT NOT NULL DEFAULT '',
          ${amount('')}, notes TEXT NOT NULL DEFAULT '', ${stamps}
        );
        CREATE TABLE direct_sales (
          id TEXT PRIMARY KEY, ${day('sold_on')}, edition_id TEXT NOT NULL, units INTEGER NOT NULL CHECK (units > 0),
          ${amount('NOT NULL')}, paid_by TEXT NOT NULL DEFAULT 'cash' CHECK (paid_by IN ('cash', 'card', 'online', 'other')),
          event_id TEXT, notes TEXT NOT NULL DEFAULT '', ${stamps}
        );
        CREATE TABLE copy_moves (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('bought', 'given', 'lost')), ${day('moved_on')}, edition_id TEXT NOT NULL,
          units INTEGER NOT NULL CHECK (units > 0), ${amount('')}, notes TEXT NOT NULL DEFAULT '', ${stamps}
        );

        CREATE TABLE trash_items_next (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('book', 'edition', 'listing', 'account', 'job', 'cost', 'event', 'sale', 'copies')),
          label TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        INSERT INTO trash_items_next (rowid, id, kind, label, payload, created_at, updated_at, device_id)
          SELECT rowid, id, kind, label, payload, created_at, updated_at, device_id FROM trash_items;
        DROP TABLE trash_items;
        ALTER TABLE trash_items_next RENAME TO trash_items;
      `);
    },
  },
  {
    version: 20,
    up(db) {
      // Launch plans, the listing kit and each store's checklist. The Trash learns to hold a plan, a task and a checklist item.
      const stamps = 'created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL';
      const date = '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';
      db.exec(`
        ALTER TABLE books ADD COLUMN categories TEXT NOT NULL DEFAULT '';
        CREATE TABLE launches (
          id TEXT PRIMARY KEY, book_id TEXT NOT NULL, release_on TEXT NOT NULL CHECK (release_on GLOB '${date}'),
          notes TEXT NOT NULL DEFAULT '', ${stamps}
        );
        CREATE TABLE launch_tasks (
          id TEXT PRIMARY KEY, launch_id TEXT, title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('cover', 'files', 'proof', 'preorder', 'listing', 'promo', 'other')),
          days_before INTEGER NOT NULL, done_on TEXT CHECK (done_on IS NULL OR done_on GLOB '${date}'),
          position INTEGER NOT NULL DEFAULT 0, ${stamps}
        );
        CREATE TABLE launch_rules (id TEXT PRIMARY KEY, series_gap_days INTEGER, any_gap_days INTEGER, ${stamps});
        CREATE TABLE store_copy (
          id TEXT PRIMARY KEY, book_id TEXT NOT NULL, store_id TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
          keywords TEXT NOT NULL DEFAULT '', categories TEXT NOT NULL DEFAULT '', ${stamps}
        );
        CREATE TABLE store_limits (
          id TEXT PRIMARY KEY, store_id TEXT NOT NULL, description_chars INTEGER, keywords_count INTEGER, keyword_chars INTEGER,
          keywords_chars INTEGER, categories_count INTEGER, ${stamps}
        );
        CREATE TABLE listing_checks (
          id TEXT PRIMARY KEY, store_id TEXT NOT NULL, title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          position INTEGER NOT NULL DEFAULT 0, ${stamps}
        );
        CREATE TABLE listing_ticks (id TEXT PRIMARY KEY, check_id TEXT NOT NULL, edition_id TEXT NOT NULL, done_on TEXT, ${stamps});

        CREATE TABLE trash_items_next (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('book', 'edition', 'listing', 'account', 'job', 'cost', 'event', 'sale', 'copies', 'launch', 'task', 'check')),
          label TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        INSERT INTO trash_items_next (rowid, id, kind, label, payload, created_at, updated_at, device_id)
          SELECT rowid, id, kind, label, payload, created_at, updated_at, device_id FROM trash_items;
        DROP TABLE trash_items;
        ALTER TABLE trash_items_next RENAME TO trash_items;
      `);
    },
  },
  {
    version: 21,
    up(db) {
      // Campaigns, what was spent on them, and counts of an audience over time. A report may only say the month, so a day or
      // a month is kept as it was given. The Trash learns to hold a campaign, its spending and a count.
      const stamps = 'created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL';
      const day = '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';
      const when = (name) => `${name} TEXT NOT NULL CHECK (${name} GLOB '${day}' OR ${name} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]')`;
      const amount = (rule) => `amount TEXT ${rule} CHECK (amount IS NULL OR (amount GLOB '[0-9]*' AND amount NOT GLOB '*[^0-9]*')),
          currency TEXT ${rule} CHECK (currency IS NULL OR currency GLOB '[A-Z][A-Z][A-Z]')`;
      db.exec(`
        CREATE TABLE campaigns (
          id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0),
          channel TEXT NOT NULL DEFAULT 'ad' CHECK (channel IN ('ad', 'promotion', 'deal', 'other')), book_id TEXT,
          starts_on TEXT NOT NULL CHECK (starts_on GLOB '${day}'), ends_on TEXT CHECK (ends_on IS NULL OR ends_on GLOB '${day}'),
          ${amount('')}, notes TEXT NOT NULL DEFAULT '', ${stamps}
        );
        CREATE TABLE ad_spend (
          id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL, ${when('spent_on')}, ${amount('NOT NULL')},
          clicks INTEGER, views INTEGER, file_name TEXT NOT NULL DEFAULT '', fingerprint TEXT NOT NULL DEFAULT '', ${stamps}
        );
        CREATE TABLE audience_counts (
          id TEXT PRIMARY KEY, measure TEXT NOT NULL CHECK (length(trim(measure)) > 0), ${when('counted_on')},
          total INTEGER NOT NULL CHECK (total >= 0), ${stamps}
        );

        CREATE TABLE trash_items_next (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('book', 'edition', 'listing', 'account', 'job', 'cost', 'event', 'sale', 'copies', 'launch', 'task', 'check', 'campaign', 'spend', 'count')),
          label TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        INSERT INTO trash_items_next (rowid, id, kind, label, payload, created_at, updated_at, device_id)
          SELECT rowid, id, kind, label, payload, created_at, updated_at, device_id FROM trash_items;
        DROP TABLE trash_items;
        ALTER TABLE trash_items_next RENAME TO trash_items;
      `);
    },
  },
  {
    version: 22,
    up(db) {
      // The views of the book list a person saves.
      db.exec(`
        CREATE TABLE saved_views (
          id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK (length(trim(name)) > 0), filter TEXT NOT NULL,
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 23,
    up(db) {
      // What each change was from and to, and who made it, so a book's history can be read and a change put back.
      db.exec(`
        ALTER TABLE changes ADD COLUMN diff TEXT;
        ALTER TABLE changes ADD COLUMN source TEXT NOT NULL DEFAULT '';
      `);
    },
  },
  {
    version: 24,
    up(db) {
      // The log of what was brought in from a file learns a second kind: direct sales.
      db.exec(`
        CREATE TABLE catalog_imports_next (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('books-csv', 'sales-csv')), file_name TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted', 'undone')),
          counts TEXT NOT NULL DEFAULT '{}', created TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, device_id TEXT NOT NULL
        );
        INSERT INTO catalog_imports_next (rowid, id, kind, file_name, status, counts, created, created_at, updated_at, device_id)
          SELECT rowid, id, kind, file_name, status, counts, created, created_at, updated_at, device_id FROM catalog_imports;
        DROP TABLE catalog_imports;
        ALTER TABLE catalog_imports_next RENAME TO catalog_imports;
      `);
    },
  },
];

module.exports = { BUILT_IN_STORES, STEPS, TABLES };
