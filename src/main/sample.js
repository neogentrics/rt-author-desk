'use strict';
// A made-up catalog for looking around: a short series, a standalone book and a few problems to find. It's filled into a
// separate library that is thrown away afterwards, so nothing in it can touch the real one. Every name is invented, and the
// dates are counted from today so the Desk always has something coming up.
const { Accounts } = require('./accounts');
const { Checklist } = require('./checklist');
const { Costs } = require('./costs');
const { Selling } = require('./selling');
const { Catalog } = require('./catalog');
const { addDays } = require('../shared/dates');
const { Launches } = require('./launch');
const { Promotion } = require('./promotion');

function fillSample(library, today) {
  const c = new Catalog(library);
  const pen = c.savePenName({ name: 'A. Writer' });
  const press = c.savePublisherName({ name: 'Harbour Lane Press', from_date: addDays(today, -700) });
  const series = c.saveSeries({ name: 'The Tidewater Books', pen_name_id: pen.id });

  const one = c.saveBook({ title: 'Tidewater', subtitle: 'A made-up first book', series_id: series.id, series_number: '1', pen_name_id: pen.id, business_status: 'live' });
  const two = c.saveBook({ title: 'Low Water', series_id: series.id, series_number: '2', pen_name_id: pen.id, business_status: 'in progress' });
  c.saveBook({ title: 'A Quiet Harbour', business_status: 'planned', notes: 'A standalone, not started.' });

  // Book one: on sale, with some things wrong on purpose.
  const ebook = c.saveEdition({ book_id: one.id, format: 'ebook', release_date: addDays(today, -300), cover_status: 'final', files_status: 'final', publisher_name_id: press.id });
  const paperback = c.saveEdition({ book_id: one.id, format: 'paperback', release_date: addDays(today, -300), page_count: 312, trim_size: '5.5 x 8.5 in', cover_status: 'final', files_status: 'final' });
  const audio = c.saveEdition({ book_id: one.id, format: 'audiobook', release_date: addDays(today, -180), length_minutes: 600 });

  const kdp = c.saveListing({ edition_id: ebook.id, store_id: 'store-kdp', status: 'live', store_item_id: 'B0SAMPLE01', program: 'Kindle Select', program_exclusive: true, program_from: addDays(today, -90), program_until: addDays(today, 90), publisher_shown: 'Harbour Lane Press' });
  c.setPrice({ listingId: kdp.id, marketplace: 'US', currency: 'USD', amount: '4.99', fromDate: addDays(today, -300) });
  c.setPrice({ listingId: kdp.id, marketplace: 'UK', currency: 'GBP', amount: '3.99', fromDate: addDays(today, -300) });
  // The same ebook, on sale at Kobo while in an exclusive program, with a different publisher name: two clashes to find.
  const kobo = c.saveListing({ edition_id: ebook.id, store_id: 'store-kobo', status: 'live', publisher_shown: 'Harbour Lane Publishing' });

  // Two people credited on the ebook. One store shows both, and Kobo leaves the editor off: another thing to find.
  const editor = c.savePerson({ name: 'Rowan Hale' });
  const artist = c.savePerson({ name: 'Mina Okoro' });
  const edited = c.saveCredit({ edition_id: ebook.id, person_id: editor.id, role: 'editor' });
  const covered = c.saveCredit({ edition_id: ebook.id, person_id: artist.id, role: 'cover-artist' });
  c.setListingCredits(kdp.id, [edited.id, covered.id]);
  c.setListingCredits(kobo.id, [covered.id]);

  const free = c.addIsbn({ number: '9780306406157', issuer: 'store', storeId: 'store-kdp', editionId: paperback.id });
  const print = c.saveListing({ edition_id: paperback.id, store_id: 'store-kdp', status: 'live', isbn_id: free.id });
  c.setPrice({ listingId: print.id, marketplace: 'US', currency: 'USD', amount: '14.99', fromDate: addDays(today, -300) });
  // A store's free ISBN, used at another store.
  c.saveListing({ edition_id: paperback.id, store_id: 'store-ingramspark', status: 'live', isbn_id: free.id });
  c.addIsbn({ number: '9781861972712', issuer: 'bought', notes: 'Bought, not used yet.' });

  const narrated = c.saveRecording({ edition_id: audio.id, voice: 'human', read_by: 'Sam Reader', exclusive: true, exclusive_store_id: 'store-acx', exclusive_until: addDays(today, 900), royalty_share: true });
  const auto = c.saveRecording({ edition_id: audio.id, voice: 'synthesized', read_by: 'Auto-narrated', replacing: 'waiting' });
  const acx = c.saveListing({ edition_id: audio.id, store_id: 'store-acx', status: 'live', recording_id: narrated.id });
  c.setPrice({ listingId: acx.id, marketplace: 'US', currency: 'USD', amount: '19.95', fromDate: addDays(today, -180) });
  c.saveListing({ edition_id: audio.id, store_id: 'store-google-play-books', status: 'live', recording_id: auto.id });

  // Book two: coming soon, and not ready.
  c.saveEdition({ book_id: two.id, format: 'ebook', release_date: addDays(today, 21), cover_status: 'draft', files_status: 'draft' });
  c.saveEdition({ book_id: two.id, format: 'paperback', release_date: addDays(today, 28), cover_status: 'not started' });

  // Three services the made-up press uses. One renews soon.
  const accounts = new Accounts(library);
  accounts.save({ name: 'Press website', kind: 'business', purpose: 'The website and its address', login_email: 'press@example.com', plan: 'Basic', amount: '120', currency: 'USD', period: 'year', renews_on: addDays(today, 12) });
  accounts.save({ name: 'Mailing list', kind: 'marketing', purpose: 'News to readers', login_email: 'writer@example.com', amount: '9', currency: 'USD', period: 'month', renews_on: addDays(today, 47), priority: 'medium' });
  accounts.save({ name: 'Amazon KDP', kind: 'store', store_id: 'store-kdp', purpose: 'Ebooks and paperbacks', login_email: 'writer@example.com', account_number: 'SAMPLE-0001', priority: 'high' });

  // A few jobs from the business checklist: one done, one due soon and one waiting for it.
  const checklist = new Checklist(library);
  const site = checklist.save({ title: 'Get a web address', phase: 'readers', amount: '15', currency: 'USD', status: 'done' }, { today }).id;
  const bank = checklist.save({ title: 'Open a bank account kept only for the business', phase: 'money', due_on: addDays(today, 9), waits_on: [] }).id;
  checklist.save({ title: 'Put up a website', phase: 'readers', waits_on: [site] });
  checklist.save({ title: 'Open your store accounts', phase: 'stores', waits_on: [bank] });

  // What one book has cost so far, and one cost of the whole business.
  const costs = new Costs(library);
  const [first] = library.list('books');
  costs.save({ amount: '150', currency: 'USD', spent_on: addDays(today, -60), category: 'cover', book_id: first.id, description: 'Cover artist' });
  costs.save({ amount: '320', currency: 'USD', spent_on: addDays(today, -45), category: 'editing', book_id: first.id, description: 'Copy edit' });
  costs.save({ amount: '12', currency: 'USD', spent_on: addDays(today, -20), category: 'software', description: 'Writing software' });

  // A fair, some copies bought for it and what was sold there.
  const selling = new Selling(library);
  const printed = library.list('editions').find((e) => e.format === 'paperback');
  if (printed) {
    const fair = selling.saveEvent({ name: 'Town book fair', held_on: addDays(today, -10), place: 'The town hall', amount: '25', currency: 'USD' }).id;
    selling.saveCopies({ kind: 'bought', edition_id: printed.id, units: 20, amount: '110', currency: 'USD', moved_on: addDays(today, -24) });
    selling.saveSale({ edition_id: printed.id, units: 6, amount: '78', currency: 'USD', sold_on: addDays(today, -10), event_id: fair });
  }
  // A launch on its way, with the first jobs done.
  const launches = new Launches(library);
  const next = library.list('books').find((b) => !library.list('launches').some((l) => l.book_id === b.id) && !library.list('editions').some((e) => e.book_id === b.id && e.release_date && e.release_date <= today));
  if (next) {
    const launch = launches.save({ book_id: next.id, release_on: addDays(today, 50) }, { today });
    for (const task of library.list('launch_tasks').filter((t) => t.launch_id === launch.id && t.days_before >= 60)) launches.saveTask({ id: task.id, done: true }, { today });
  }
  return { books: 3 };

  // A newsletter feature that ran last month, and a mailing list that is growing.
  const promotion = new Promotion(library);
  const feature = promotion.saveCampaign({ name: 'Newsletter feature', channel: 'promotion', starts_on: addDays(today, -40), ends_on: addDays(today, -34), amount: '40', currency: 'USD' });
  promotion.saveSpend({ campaign_id: feature.id, spent_on: addDays(today, -40), amount: '35', currency: 'USD' });
  for (const [ago, total] of [[90, 180], [60, 214], [30, 262], [1, 305]]) promotion.saveCount({ measure: 'Mailing list', counted_on: addDays(today, -ago), total });
}

module.exports = { addDays, fillSample };
