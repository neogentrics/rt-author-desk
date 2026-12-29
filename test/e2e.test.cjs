'use strict';
// End-to-end tests: the real app, driven through its window. They need a display and an installed Electron, so they run when
// asked (npm run test:e2e), on a computer with a screen or under xvfb-run -a on a server. Everything the unit tests can't reach is here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch } = require('./e2e/driver.cjs');

// `npm run test:e2e` asks for them by name; so does RTAD_E2E=1. A plain `npm test` skips them, since they need a screen.
const enabled = process.env.RTAD_E2E === '1' || process.env.npm_lifecycle_event === 'test:e2e';
const e2e = (name, fn, launchOptions) => test(name, { skip: !enabled && 'run npm run test:e2e (or set RTAD_E2E=1) to try the real app', timeout: 60_000 }, async () => {
  const app = await launch(launchOptions);
  try {
    await fn(app);
    assert.deepEqual(app.problems, [], 'the page reported no errors');
  } finally {
    await app.close();
  }
});

e2e('a series, a pen name and a book are made together, right in the book form', async (app) => {
  await app.run('void AD.addBook()');
  await app.until("document.querySelector('dialog #f-title')", 'the Add a book form');
  await app.fill('#f-title', 'Tidewater');
  await app.fill('#f-pen_name_id', '__new__');
  await app.until("!document.querySelector('#f-pen_name_id-new').hidden", 'a box for the new pen name');
  await app.fill('#f-pen_name_id-new', 'A. Writer');
  await app.fill('#f-series_id', '__new__');
  await app.fill('#f-series_id-new', 'The Tidewater Books');
  await app.fill('#f-series_number', '1');
  await app.clickText('Save', 'dialog');
  await app.until("location.hash.startsWith('#/book/')", 'the book to open');

  const [book] = await app.call('books');
  assert.equal(book.title, 'Tidewater');
  assert.equal(book.series_name, 'The Tidewater Books');
  assert.equal(book.pen_name, 'A. Writer');
  const names = await app.call('names');
  assert.equal(names.series.length, 1);
  assert.equal(names.penNames.length, 1);
  assert.equal(names.series[0].pen_name_id, names.penNames[0].id, 'the new series is under the new pen name');
});

e2e('a new name has to be given a name, and nothing is made until it is', async (app) => {
  await app.run('void AD.addBook()');
  await app.until("document.querySelector('dialog #f-title')");
  await app.fill('#f-title', 'A Book');
  await app.fill('#f-series_id', '__new__');
  await app.clickText('Save', 'dialog');
  await app.until("document.querySelector('dialog .error:not([hidden])')", 'a message');
  assert.match(await app.run("document.querySelector('dialog .error').textContent"), /Give the new series a name/);
  assert.equal((await app.call('books')).length, 0);
  assert.equal((await app.call('names')).series.length, 0);
});

e2e('a book can be moved into a new series, and a save that fails does not make the series twice', async (app) => {
  const book = await app.call('saveBook', { title: 'Standalone' });
  await app.goTo(`#/book/${book.id}`);
  await app.until("[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Edit')");
  // The first save of the book fails, as if the disk were full. The new series has been made by then.
  await app.run("(() => { const call = AD.call; let failed = false; AD.call = async (name, args) => { if (name === 'saveBook' && !failed) { failed = true; throw new Error('The disk is full.'); } return call(name, args); }; })()");
  await app.clickText('Edit', 'main');
  await app.until("document.querySelector('dialog #f-series_id')");
  await app.fill('#f-series_id', '__new__');
  await app.fill('#f-series_id-new', 'Late Series');
  await app.clickText('Save', 'dialog');
  await app.until("document.querySelector('dialog .error:not([hidden])')", 'the failure to be shown');
  assert.match(await app.run("document.querySelector('dialog .error').textContent"), /disk is full/);
  assert.equal((await app.call('names')).series.length, 1, 'made once, before the save failed');
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog')", 'the form to close');
  const [saved] = await app.call('books');
  assert.equal(saved.series_name, 'Late Series');
  assert.equal((await app.call('names')).series.length, 1, 'and still once after the second try');
});

e2e('an empty Calendar and an empty Audiobooks page say what to do and have the button for it', async (app) => {
  await app.goTo('#/calendar');
  await app.until("document.querySelector('main .empty button.primary')", 'the Calendar\'s button');
  assert.match(await app.run("document.querySelector('main .empty').textContent"), /no books yet/);
  assert.equal(await app.run("document.querySelector('main .empty button.primary').textContent"), 'Add a book');
  await app.goTo('#/audiobooks');
  await app.until("document.querySelector('main .empty button.primary')");
  assert.equal(await app.run("document.querySelector('main .empty button.primary').textContent"), 'Add a book');
  await app.click('main .empty button.primary');
  await app.until("document.querySelector('dialog #f-title')", 'the Add a book form to open from there');
  await app.run("document.querySelector('dialog').close()");

  // With a book but no editions, and then with an edition, the buttons change to the next thing to do.
  const book = await app.call('saveBook', { title: 'Tidewater' });
  await app.goTo('#/calendar');
  await app.until("document.querySelector('main .empty a.button')", 'a link to the books');
  assert.match(await app.run("document.querySelector('main .empty').textContent"), /Open a book and add one/);
  await app.goTo('#/audiobooks');
  await app.until("document.querySelector('main .empty button.primary')");
  assert.equal(await app.run("document.querySelector('main .empty button.primary').textContent"), 'Add an audiobook');

  await app.call('saveEdition', { book_id: book.id, format: 'ebook' });
  await app.goTo('#/calendar');
  await app.until("document.querySelector('main .empty button.primary')");
  assert.equal(await app.run("document.querySelector('main .empty button.primary').textContent"), 'Date a release');
  await app.click('main .empty button.primary');
  await app.until("document.querySelector('dialog #f-edition')");
  const choices = await app.run("[...document.querySelectorAll('dialog #f-edition option')].map((o) => o.textContent)");
  assert.deepEqual(choices, ['(choose)', 'Tidewater: ebook']);
  await app.fill('#f-edition', (await app.call('editionChoices'))[0].id);
  await app.fill('#f-release_date', '2027-03-01');
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog')");
  await app.until("document.body.innerText.includes('March 2027')", 'the release on the calendar');
  assert.match(await app.run("document.querySelector('main').textContent"), /Tidewater/);
});

e2e('Add an audiobook from the empty Audiobooks page opens the book with the new edition', async (app) => {
  const book = await app.call('saveBook', { title: 'Tidewater' });
  await app.goTo('#/audiobooks');
  await app.until("document.querySelector('main .empty button.primary')");
  await app.click('main .empty button.primary');
  await app.until("document.querySelector('dialog #f-book_id')");
  await app.fill('#f-book_id', book.id);
  await app.fill('#f-length_minutes', '480');
  await app.clickText('Save', 'dialog');
  await app.until("location.hash.startsWith('#/book/')", 'the book to open');
  const editions = (await app.call('book', { id: book.id })).editions;
  assert.deepEqual(editions.map((e) => [e.format, e.length_minutes]), [['audiobook', 480]]);
  await app.goTo('#/audiobooks');
  await app.until("document.querySelector('main table')", 'the tracker, now it has an audiobook');
});

// A made-up export shaped like Notion's, in a file the app is told to open instead of showing its file dialog.
const NOTION = [
  'Title,Series,Status,Formats,Publish Date,Amazon Link,Notes',
  'Tidewater,The Tidewater Books (https://www.notion.so/The-Tidewater-Books-0a1b2c3d),Published,"Ebook, Paperback, Audiobook","March 1, 2025",https://www.amazon.com/dp/B0SAMPLE01,First book',
  'Low Water,The Tidewater Books (https://www.notion.so/The-Tidewater-Books-0a1b2c3d),Parked,"Ebook, Zine",November 18 2026 → November 25 2026,,',
  'A Quiet Harbour,,Idea,,,,',
  ',,Published,Ebook,,,',
].join('\n');
const csvFile = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-csv-'));
  const file = path.join(dir, 'books.csv');
  fs.writeFileSync(file, `\uFEFF${NOTION}`);
  return file;
};

e2e('books come in from a Notion-style file: match the columns, fix what is not known, bring them in, and take it all back', async (app) => {
  await app.goTo('#/books');
  await app.until("document.querySelector('main .empty')", 'the empty Books page');
  assert.match(await app.run("document.querySelector('main .empty').textContent"), /bring it in as a CSV file/);
  await app.clickText('Bring in books from a file…', 'main .empty');
  await app.until("document.querySelector('dialog.import-dialog #col-title')", 'the column matching step');

  // The guess is right for a Notion export, so there is nothing to fix. The first rows are shown beside each column.
  const guess = await app.run("Object.fromEntries([...document.querySelectorAll('dialog select[id^=col-]')].map((s) => [s.id.slice(4), s.selectedOptions[0].textContent]))");
  assert.deepEqual(guess, { title: 'Title', subtitle: '(not in the file)', series: 'Series', seriesNumber: '(not in the file)', penName: '(not in the file)', status: 'Status', formats: 'Formats', releaseDate: 'Publish Date', pages: '(not in the file)', trim: '(not in the file)', isbn: '(not in the file)', link: 'Amazon Link', notes: 'Notes' });
  await app.clickText('Check what it found', 'dialog');
  await app.until("document.querySelector('dialog .import-list')", 'the preview');
  const summary = await app.run("document.querySelector('dialog .import-body p').textContent");
  assert.match(summary, /3 books will be added/);
  assert.match(summary, /1 can't be used/);
  assert.match(await app.run("document.querySelector('dialog .import-body').textContent"), /Parked/, 'the status it does not know is listed');

  // Parked means pulled, and the Zine is left out, which is what the app already does with it.
  await app.run("(() => { const s = [...document.querySelectorAll('dialog tr.attention select')][0]; s.value = 'pulled'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await app.until("[...document.querySelectorAll('dialog .import-list tbody tr')].some((r) => r.textContent.includes('Pulled'))", 'the row to show Pulled');
  await app.clickText('Bring in 3 books', 'dialog');
  await app.until("!document.querySelector('dialog')", 'the window to close');
  await app.until("location.hash === '#/books' && document.querySelector('main table')", 'the books list');

  const books = await app.call('books');
  assert.deepEqual(books.map((b) => [b.title, b.series_name, b.business_status, b.formats]).sort(), [
    ['A Quiet Harbour', null, 'planned', []],
    ['Low Water', 'The Tidewater Books', 'pulled', ['ebook']],
    ['Tidewater', 'The Tidewater Books', 'live', ['ebook', 'paperback', 'audiobook']],
  ]);
  const grid = (await app.call('book', { id: books.find((b) => b.title === 'Tidewater').id })).editions[0];
  assert.equal(grid.listings[0].store_item_id, 'B0SAMPLE01');

  // The imports card is on the page, and Undo takes everything back.
  await app.until("document.querySelector('main section[aria-labelledby=imports-h]')", 'the card that lists imports');
  assert.match(await app.run("document.querySelector('main section[aria-labelledby=imports-h]').textContent"), /books\.csv.*3 books/);
  await app.clickText('Undo', 'main section[aria-labelledby=imports-h]');
  await app.until("document.querySelector('dialog')", 'the question');
  await app.clickText('Undo the import', 'dialog');
  await app.until("document.querySelector('main .empty')", 'the empty Books page again');
  assert.equal((await app.call('books')).length, 0);
  assert.equal((await app.call('names')).series.length, 0, 'the series the import made went too');
}, { env: { RTAD_TEST_FILES: JSON.stringify({ books: csvFile() }) } });

e2e('a part the books import has nothing to say for is left out, and never written as "null"', async (app) => {
  const nulls = "[...document.querySelector('dialog.import-dialog .import-body').childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent)";
  await app.goTo('#/books');
  await app.until("document.querySelector('main .empty')");
  await app.clickText('Bring in books from a file…', 'main .empty');
  await app.until("document.querySelector('dialog.import-dialog #col-title')");
  assert.deepEqual(await app.run(nulls), [], 'choosing the columns');
  await app.clickText('Check what it found', 'dialog');
  await app.until("document.querySelector('dialog .import-list')");
  assert.deepEqual(await app.run(nulls), [], 'checking what it found');
  await app.clickText('Back', 'dialog');
  await app.until("document.querySelector('dialog.import-dialog #col-title')");
  assert.deepEqual(await app.run(nulls), [], 'and back again');
}, { env: { RTAD_TEST_FILES: JSON.stringify({ books: csvFile() }) } });

e2e('a file with no title column is stopped in step one, and a repeat import is refused in words', async (app) => {
  await app.goTo('#/books');
  await app.until("document.querySelector('main .empty')");
  await app.clickText('Bring in books from a file…', 'main .empty');
  await app.until("document.querySelector('dialog.import-dialog #col-title')");
  await app.fill('#col-title', '');
  assert.equal(await app.run("document.querySelector('dialog .actions .primary').disabled"), true, 'the title column is needed to go on');
  await app.fill('#col-title', '0');
  await app.clickText('Check what it found', 'dialog');
  await app.until("document.querySelector('dialog .import-list')");
  await app.clickText('Bring in 3 books', 'dialog');
  await app.until("!document.querySelector('dialog')");

  await app.clickText('Bring in books from a file…', 'main');
  await app.until("document.querySelector('dialog.import-dialog #col-title')");
  await app.clickText('Check what it found', 'dialog');
  await app.until("document.querySelector('dialog .import-list')");
  assert.match(await app.run("document.querySelector('dialog .import-body p').textContent"), /0 books will be added/);
  assert.equal(await app.run("document.querySelector('dialog .actions .primary').disabled"), true, 'nothing new to bring in');
  assert.equal(await app.run("document.querySelector('dialog .actions .primary').textContent"), 'Nothing to bring in');
}, { env: { RTAD_TEST_FILES: JSON.stringify({ books: csvFile() }) } });

// The installed list: a copy of the app that says it is installed leaves a small file with its own version in it. Run from the source
// it says nothing, so the test names the program to start (and a folder of its own to leave the file in).
const shared = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-link-'));
const stand = path.join(shared, 'program');
fs.writeFileSync(stand, 'x', { mode: 0o755 });
e2e('an installed copy leaves the installed-list file, with its version in it', async () => {
  const file = path.join(shared, 'installed', 'rt-author-desk.json');
  assert.ok(fs.existsSync(file), 'the file is there once the app has opened');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { id: 'rt-author-desk', name: 'RT Author Desk', version: require('../package.json').version, launch: stand, protocol: 1 });
}, { env: { NMR_LINK_DIR: shared, RTAD_INSTALLED_LAUNCH: stand } });

const quiet = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-link-'));
e2e('run from its source, the app does not say it is installed', async () => {
  assert.deepEqual(fs.readdirSync(quiet), [], 'nothing was written');
}, { env: { NMR_LINK_DIR: quiet } });

// App Link, in the real app. It is off at first and nothing listens; the switch in Preferences turns it on and off; and another app that asks to link only
// asks: the person answers in this app (the tests answer for them, which only an app run from its source can do), and nothing in the library goes with it.
const waitFor = async (check, what) => { for (let i = 0; i < 80; i += 1) { if (check()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(`${what} never happened`); };
const otherApp = (folder) => {
  const { AppLink } = require('../src/main/app-link');
  let links = {};
  return { links: () => links, server: new AppLink({ id: 'rt-story-tracker', name: 'RT Story Tracker', folder, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'rtad-other-')), version: '3.16.0', load: () => links, save: (next) => { links = next; }, ask: async () => true }) };
};
const linkNo = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-applink-'));
e2e('App Link: off at first, nothing listens; the switch turns it on, a request to link is a no unless the person says yes, and off puts it away', async (app) => {
  const presence = path.join(linkNo, 'rt-author-desk.json');
  assert.equal(fs.existsSync(presence), false, 'off at first: no file, nothing to find');
  await app.run("void AD.openPreferences('applink')");
  await app.until("document.querySelector('dialog#preferences[open] #pref-applink')", 'Preferences');
  assert.equal(await app.run("document.querySelector('#pref-applink').checked"), false);
  assert.match(await app.run("document.querySelector('#pref-linked').textContent"), /Nothing is listening while this is off/);
  await app.click('#pref-applink');
  await waitFor(() => fs.existsSync(presence), 'the app leaving its file');
  assert.equal(JSON.parse(fs.readFileSync(presence, 'utf8')).id, 'rt-author-desk');
  assert.equal((await app.run('window.desk.settings()')).appLink, true, 'and the choice is kept');
  const other = otherApp(linkNo);
  assert.equal((await other.server.found())[0]?.id, 'rt-author-desk', 'another app can find it, running');
  // Asking, even repeatedly, as another app's Link all would: the person (here, the test's "no") answers, and nothing is linked.
  await assert.rejects(other.server.pairWith('rt-author-desk'), (error) => error.code === 'declined');
  assert.deepEqual(other.links(), {});
  assert.match(await app.run("document.querySelector('#pref-linked').textContent"), /No apps are linked/);
  await app.click('#pref-applink');
  await waitFor(() => !fs.existsSync(presence), 'the file going');
  assert.deepEqual(await other.server.found(), [], 'switched off, nothing is there to find');
}, { env: { NMR_LINK_DIR: linkNo, RTAD_LINK_ANSWER: 'no', RTAD_LINK_KEEPER: 'test' } });

const linkYes = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-applink-'));
e2e('App Link: when the person says yes the app is linked, Preferences lists it, and Remove takes the link away', async (app) => {
  assert.ok((await app.run("window.desk.saveSettings({ appLink: true })")).appLink, 'turned on');
  const other = otherApp(linkYes);
  await other.server.pairWith('rt-author-desk');
  assert.ok(Object.values(other.links())[0].key, 'the other app holds a key');
  await app.run("void AD.openPreferences('applink')");
  await app.until("document.querySelector('dialog#preferences[open] #pref-linked li button')", 'the linked app in Preferences');
  assert.equal(await app.run("document.querySelector('#pref-linked li span').textContent"), 'RT Story Tracker');
  assert.equal(await app.run("document.querySelector('#pref-linked li button').getAttribute('aria-label')"), 'Remove the link with RT Story Tracker');
  await app.click('#pref-linked li button');
  await app.until("document.querySelector('#pref-linked li.help')", 'the list emptied');
  const me = (await other.server.found())[0];
  await assert.rejects(require('../src/main/app-link').call(me.endpoint, 'status', { app: 'rt-story-tracker', key: Object.values(other.links())[0].key }), (error) => error.code === 'not_linked');
}, { env: { NMR_LINK_DIR: linkYes, RTAD_LINK_ANSWER: 'yes', RTAD_LINK_KEEPER: 'test' } });

// Another app's Link all starts this app with nothing to say who did, so it leaves a small file first. With App Link off the person is asked once; a yes
// turns it on, and a no leaves everything as it was. (The tests answer the question for the person, as above.)
const { writeMarker } = require('../src/main/link-all-marker');
const startedYes = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-applink-'));
writeMarker(startedYes, { to: 'rt-author-desk', from: 'rt-story-tracker' });
e2e('Started by another app\'s Link all with App Link off: a yes turns it on, and the file is taken away', async (app) => {
  await waitFor(() => fs.existsSync(path.join(startedYes, 'rt-author-desk.json')), 'the app turning App Link on');
  assert.equal((await app.run('window.desk.settings()')).appLink, true);
  assert.equal(fs.existsSync(path.join(startedYes, 'link-all', 'rt-author-desk.json')), false);
}, { env: { NMR_LINK_DIR: startedYes, RTAD_LINK_ANSWER: 'yes', RTAD_LINK_KEEPER: 'test' } });

const startedNo = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-applink-'));
writeMarker(startedNo, { to: 'rt-author-desk', from: 'rt-story-tracker' });
e2e('Started by another app\'s Link all with App Link off: a no leaves it off, with nothing listening', async (app) => {
  await waitFor(() => !fs.existsSync(path.join(startedNo, 'link-all', 'rt-author-desk.json')), 'the file being taken away');
  assert.equal((await app.run('window.desk.settings()')).appLink, false);
  assert.equal(fs.existsSync(path.join(startedNo, 'rt-author-desk.json')), false, 'nothing is listening, so there is nothing to find');
}, { env: { NMR_LINK_DIR: startedNo, RTAD_LINK_ANSWER: 'no', RTAD_LINK_KEEPER: 'test' } });

// The suite's update card (recon-core's update-notice), in place of the strips that used to sit under the toolbar. The tests say an update is ready the way only a
// copy run from its source can (RTAD_FAKE_UPDATE).
e2e('An update that is ready shows the suite\'s card, not a bar: Restart to update and Later, at the bottom, without taking the keyboard', async (app) => {
  await app.until("document.querySelector('.rt-update-notice:not([hidden])')", 'the update card');
  const card = await app.run(`(() => {
    const el = document.querySelector('.rt-update-notice'), r = el.getBoundingClientRect(), bar = document.getElementById('toolbar').getBoundingClientRect();
    return { text: el.querySelector('.rt-update-text').textContent, buttons: [...el.querySelectorAll('button')].map((b) => b.textContent), label: el.getAttribute('aria-label'),
      centre: Math.abs((r.left + r.width / 2) - document.documentElement.clientWidth / 2) < 2, where: [r.left, r.width, document.documentElement.clientWidth], bottom: innerHeight - r.bottom, belowToolbar: r.top > bar.bottom,
      focus: document.activeElement === document.body, moduleLeft: typeof window.module, oldBars: document.querySelectorAll('#bars .bar').length, role: document.querySelector('.rt-update-sr[role=status]')?.textContent };
  })()`);
  assert.equal(card.text, 'Version 9.9.9 is ready to install.');
  assert.deepEqual(card.buttons, ['Restart to update', 'Later']);
  assert.equal(card.label, 'Update');
  assert.equal(card.centre, true, `at the bottom centre (${card.where})`);
  assert.ok(card.bottom > 0 && card.bottom < 60, `at the bottom (${card.bottom}px up)`);
  assert.equal(card.belowToolbar, true, 'it does not cover the toolbar');
  assert.equal(card.focus, true, 'it did not take the keyboard');
  assert.equal(card.moduleLeft, 'undefined', 'the card\'s script was given a `module` for a moment and no script after it sees one');
  assert.equal(card.oldBars, 0, 'and no bar under the toolbar says it too');
  assert.match(card.role, /Version 9\.9\.9 is ready to install\./, 'it is said to a screen reader');
  // Restart goes to the updater, once.
  await app.run("window.__restarts = 0; AD.updateCard.restart = () => { window.__restarts += 1; }; true");
  await app.click('.rt-update-primary');
  assert.equal(await app.run('window.__restarts'), 1);
  // Later with the mouse: the card goes, a dot stays on Help, and the Help menu still has Restart to Update (menu.test.cjs).
  await app.click('.rt-update-later');
  await app.until("document.querySelector('.rt-update-notice').hidden", 'the card to go');
  const after = await app.run(`({ dot: document.getElementById('tb-help').hasAttribute('data-update-dot'), dotWords: document.getElementById('tb-help').textContent, label: document.getElementById('tb-help').getAttribute('aria-label') })`);
  assert.equal(after.dot, true, 'a dot on Help');
  assert.match(after.dotWords, /Update ready/, 'which a screen reader says too');
  // A toolbar drawn again (the person changes what it shows) keeps the dot.
  await app.run('AD.drawToolbar()');
  assert.equal(await app.run("document.getElementById('tb-help').hasAttribute('data-update-dot')"), true, 'the new Help button has it');
  // A newer version brings the card back.
  await app.run("AD.updateCard.update({ state: 'ready', version: '9.9.10' })");
  await app.until("!document.querySelector('.rt-update-notice').hidden", 'the card for the newer version');
  assert.equal(await app.run("document.getElementById('tb-help').hasAttribute('data-update-dot')"), false, 'the dot goes while the card is up');
}, { env: { RTAD_FAKE_UPDATE: '9.9.9' } });

e2e('The update card by keyboard: Tab reaches both buttons, Escape on the card means Later and gives the focus back', async (app) => {
  await app.until("document.querySelector('.rt-update-notice:not([hidden])')", 'the update card');
  await app.run("document.getElementById('tb-help').focus(); true");
  await app.run("document.querySelector('.rt-update-primary').focus(); true");
  assert.equal(await app.run("document.activeElement.textContent"), 'Restart to update');
  await app.key('Tab');
  assert.equal(await app.run("document.activeElement.textContent"), 'Later', 'Tab reaches Later');
  await app.key('Escape');
  await app.until("document.querySelector('.rt-update-notice').hidden", 'Escape to put it off');
  assert.equal(await app.run("document.activeElement.id"), 'tb-help', 'back where it was');
  assert.equal(await app.run("document.getElementById('tb-help').hasAttribute('data-update-dot')"), true);
}, { env: { RTAD_FAKE_UPDATE: '9.9.9' } });

e2e('With nothing to update to there is no card and no dot', async (app) => {
  assert.equal(await app.run("document.querySelector('.rt-update-notice').hidden"), true);
  assert.equal(await app.run("document.querySelectorAll('[data-update-dot]').length"), 0);
  // Downloading shows nothing either: the card is for an update that is ready.
  await app.run("AD.updateCard.update({ state: 'downloading', version: '9.9.9' })");
  assert.equal(await app.run("document.querySelector('.rt-update-notice').hidden"), true);
  // And a build that can't replace itself says it is available, with the way to the download page.
  await app.run("AD.updateCard.update({ state: 'available', version: '9.9.9' })");
  assert.equal(await app.run("document.querySelector('.rt-update-text').textContent"), 'Version 9.9.9 is available.');
  assert.deepEqual(await app.run("[...document.querySelectorAll('.rt-update-notice button')].map((b) => b.textContent)"), ['Open the download page', 'Later']);
  await app.run("window.__pages = 0; AD.updateCard.download = () => { window.__pages += 1; }; true");
  await app.click('.rt-update-primary');
  assert.equal(await app.run('window.__pages'), 1);
});

// Backups, from Preferences: choose a folder (the app's own folder dialog is bypassed in these tests), back up, and see the file.
const backupFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-backups-'));
e2e('Preferences: choose a folder, back up now, and find a backup there that checks out', async (app) => {
  await app.call('saveBook', { title: 'Tidewater' });
  await app.run("void AD.openPreferences('backups')");
  await app.until("document.querySelector('#backup-choose')", 'the Backups section');
  assert.match(await app.run("document.querySelector('.backup-folder').textContent"), /No folder chosen yet/);
  await app.click('#backup-choose');
  await app.until(`document.querySelector('.backup-folder').textContent === ${JSON.stringify(backupFolder)}`, 'the chosen folder');
  await app.fill('#pref-backup-every', 'day');
  await app.until("document.querySelector('#pref-backup-every').value === 'day'");
  await app.click('#backup-now');
  await app.until("/Last backup:/.test(document.querySelector('dialog[id=preferences] p[role=status]').textContent)", 'the backup to finish');
  const made = fs.readdirSync(backupFolder);
  assert.equal(made.length, 1);
  assert.match(made[0], /^RT Author Desk backup \d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.rtadbackup$/);
  const info = require('../src/main/backups').verifyBackup(path.join(backupFolder, made[0]));
  assert.equal(info.holds.books, 1);
  assert.equal(info.version, require('../package.json').version);
}, { env: { RTAD_TEST_FILES: JSON.stringify({ backupFolder }) } });

// Looking for a new version is the one thing the app does on the network, so it has a switch, and the switch is kept.
e2e('Preferences: looking for new versions can be turned off, and the choice is kept', async (app) => {
  await app.run("void AD.openPreferences('updates')");
  await app.until("document.querySelector('#pref-updates')", 'the Updates section');
  assert.equal(await app.run("document.querySelector('#pref-updates').checked"), true, 'on to begin with, as it always was');
  assert.match(await app.run("document.querySelector('#pref-updates').closest('.field').textContent"), /GitHub[\s\S]*Nothing from your library/);
  await app.click('#pref-updates');
  await app.until("document.querySelector('#pref-updates').checked === false");
  const saved = () => JSON.parse(fs.readFileSync(path.join(app.userData, 'settings.json'), 'utf8'));
  for (let i = 0; i < 40 && saved().autoUpdate !== false; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(saved().autoUpdate, false, 'it was written down');
  assert.equal((await app.run('window.desk.settings()')).autoUpdate, false);
  await app.click('#pref-updates');
  await app.until("document.querySelector('#pref-updates').checked === true");
});

// The calculator, by the cent: each number below was worked out by hand from the card's rule (the same ones test/calculator.test.cjs checks).
e2e('Calculator: a price shows what each store\'s rates earn, a price under a line says so, and working backwards finds the price', async (app) => {
  await app.goTo('#/calculator');
  await app.until("document.querySelector('#calc-format')", 'the Calculator to open');
  assert.equal(await app.run("document.querySelector('main h1').textContent"), 'Calculator');
  assert.deepEqual(await app.run("[...document.querySelectorAll('#calc-format option')].map((o) => o.value)"), ['ebook', 'paperback', 'hardcover', 'audiobook'], 'the formats that have a rate card');
  // The answer for one store, in the part of the screen that worked it out (what a price earns, or what to charge).
  const block = (title, part = 'calc-earn-h') => `[...document.querySelectorAll('section[aria-labelledby=${part}] section.card')].find((s) => s.querySelector('h3')?.textContent.trim().startsWith(${JSON.stringify(title)}))?.textContent ?? ''`;
  const said = (id) => `document.querySelector('section[aria-labelledby=${id}] [role=status]').textContent`;

  // A paperback needs the printing cost and not the file size, and says so when it is missing.
  await app.fill('#calc-format', 'paperback');
  assert.equal(await app.run("document.querySelector('#calc-printing').closest('.field').hidden"), false);
  assert.equal(await app.run("document.querySelector('#calc-size').closest('.field').hidden"), true);
  await app.fill('#calc-price', '12.99');
  await app.click('#calc-earn');
  await app.until("document.querySelector('section[aria-labelledby=calc-earn-h] [role=alert]:not([hidden])')", 'the printing cost to be asked for');
  assert.match(await app.run("document.querySelector('section[aria-labelledby=calc-earn-h] [role=alert]').textContent"), /Enter the printing cost/);

  // 0.60 x 12.99 = 7.794, less 4.25 = 3.544, which is $3.54, at KDP; the other stores' rates come out lower
  await app.fill('#calc-printing', '4.25');
  await app.click('#calc-earn');
  await app.until("document.querySelector('#calc-earn-0')", 'the answer');
  assert.match(await app.run(said('calc-earn-h')), /At \$12\.99, the best is Amazon KDP, Amazon\.com, 60% \(list price \$9\.99 or more\): \$3\.54 on each copy\./);
  const kdp = await app.run(block('Amazon KDP, Amazon.com'));
  assert.match(kdp, /60% \(list price \$9\.99 or more\) Best here\$7\.79Printing cost \$4\.25\$3\.54/);
  assert.match(kdp, /The price can be at most \$9\.98 for this option\./, 'a rate this price does not fit says why');
  assert.match(await app.run(block('Barnes & Noble Press')), /\$2\.89/, '0.55 x 12.99 = 7.1445, less 4.25 = 2.8945');
  assert.match(await app.run(block('Amazon KDP, Expanded distribution')), /\$0\.95/, '0.40 x 12.99 = 5.196, less 4.25 = 0.946');
  assert.match(kdp, /Rates read on the store's own page/);
  assert.match(kdp, /What to know about these rates/, 'what to know about a rate is one press away');
  assert.match(await app.run(block('Barnes & Noble Press')), /Not confirmed on the store's own page\./, 'a card that was not read on the store\'s page says so');
  assert.deepEqual(await audit(app), [], 'the screen with an answer on it passes the accessibility checks');

  // a price one cent under the line says what stepping over it would earn
  await app.fill('#calc-price', '9.98');
  await app.click('#calc-earn');
  await app.until("/Worth knowing/.test(document.querySelector('#view').textContent)", 'the line to be pointed out');
  assert.match(await app.run(block('Amazon KDP, Amazon.com')), /Worth knowing: At \$9\.99 .*\$1\.74 a copy, against \$0\.74 now/);
  // 0.40 x 9.98 = 3.992, less 4.25 = -0.258, which is -$0.26: a copy loses money, and it says so
  assert.match(await app.run(block('Amazon KDP, Expanded distribution')), /-\$0\.26.*loses money/);

  // working backwards: (3.00 + 4.25) / 0.60 = 12.0833, rounded up to $12.09
  await app.fill('#calc-want', '3.00');
  await app.click('#calc-want-go');
  await app.until("document.querySelector('#calc-want-0')", 'the price');
  assert.match(await app.run(said('calc-want-h')), /To earn \$3\.00 on each copy, the lowest price is \$12\.09, at Amazon KDP, Amazon\.com, 60% \(list price \$9\.99 or more\)\./);
  assert.match(await app.run(block('Amazon KDP, Amazon.com', 'calc-want-h')), /Cheapest here\$12\.09\$3\.00/);
  assert.match(await app.run(block('Amazon KDP, Amazon.com')), /Worth knowing/, 'and the answer above it is still there');

  // an ebook asks for the file size instead; Barnes & Noble Press has no delivery cost: 0.70 x 4.99 = 3.493, which is $3.49, against KDP's $3.27
  await app.fill('#calc-format', 'ebook');
  assert.equal(await app.run("document.querySelector('#calc-printing').closest('.field').hidden"), true);
  assert.equal(await app.run("document.querySelector('#calc-size').closest('.field').hidden"), false);
  await app.fill('#calc-price', '4.99');
  await app.fill('#calc-size', '1.5');
  await app.click('#calc-earn');
  await app.until("document.querySelector('#calc-earn-0')", 'the ebook answer');
  assert.match(await app.run(said('calc-earn-h')), /the best is Barnes & Noble Press, 70% of the retail price: \$3\.49 on each copy\./);
  assert.match(await app.run(block('Amazon KDP, Amazon.com')), /70% option Best here\$3\.49Delivery cost \$0\.23\$3\.27/);

  // the date picks the card in force: before 7 July 2026 KDP's 70% band stopped at $9.99
  await app.fill('#calc-date', '2026-07-06');
  await app.until("/Until July 6, 2026/.test(document.querySelector('#view').textContent)", 'the earlier cards');
  await app.fill('#calc-price', '10.99');
  await app.click('#calc-earn');
  await app.until("document.querySelector('#calc-earn-0')", 'the earlier answer');
  assert.match(await app.run(block('Amazon KDP, Amazon.com')), /The price can be at most \$9\.99 for this option\./);

  // a price that is not a number is said once, not once for each store
  await app.fill('#calc-price', 'abc');
  await app.click('#calc-earn');
  await app.until("document.querySelector('section[aria-labelledby=calc-earn-h] [role=alert]:not([hidden])')", 'the mistake to be named');
  assert.match(await app.run("document.querySelector('section[aria-labelledby=calc-earn-h] [role=alert]').textContent"), /The price isn't a number: "abc"\./);
  assert.equal(await app.run("document.querySelectorAll('#calc-earn-0').length"), 0);
});

test('Quick calculator: without RT Calculator it asks, remembers the answer, and can ask again', { skip: !enabled && 'run npm run test:e2e (or set RTAD_E2E=1) to try the real app', timeout: 90_000 }, async () => {
  const link = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-link-'));
  const app = await launch({ env: { NMR_LINK_DIR: link, RTAD_TEST_FILES: link } });
  const saved = () => JSON.parse(fs.readFileSync(path.join(app.userData, 'settings.json'), 'utf8')).calculatorChoice;
  try {
    for (const screen of ['money', 'royalties', 'calculator']) {
      await app.goTo(`#/${screen}`);
      await app.until("document.querySelector('main [data-quick-calc]')", `the button on ${screen}`);
    }
    await app.run("document.querySelector('main [data-quick-calc]').click()");
    await app.until("document.querySelector('dialog[open] #qc-system')", 'the question');
    await app.run("document.querySelector('#qc-install').click()");
    await app.until("/download page/.test(document.getElementById('toast')?.textContent ?? '')", 'the download page');
    assert.equal(saved(), 'install');
    await app.run("document.querySelector('#qc-change').click()");
    await app.until("document.querySelector('dialog[open] #qc-system')", 'the question again');
    assert.equal(saved(), '');
  } finally {
    await app.close();
    fs.rmSync(link, { recursive: true, force: true });
  }
});

// A rate card of your own: copied from one the app ships, changed, used by the calculator in place of the shipped one, and taken away again.
e2e('Calculator: a card of your own is made from a shipped one, wins over it, can be changed, and goes when removed', async (app) => {
  await app.goTo('#/calculator');
  await app.until("document.querySelector('#calc-add-card')", 'the Calculator');
  await app.click('#calc-add-card');
  await app.until("document.querySelector('dialog #cc-start')", 'the card form');
  await app.fill('#cc-start', 'kdp-paperback-usd-amazon');
  assert.equal(await app.run("document.querySelector('#cc-format').value"), 'paperback');
  assert.equal(await app.run("document.querySelectorAll('dialog fieldset legend').length"), 2, 'the two rates were copied in');
  // a mistake is said in words and keeps the form open
  await app.fill('#cc-currency', 'dollars');
  await app.click('#cc-save');
  await app.until("document.querySelector('dialog [role=alert]:not([hidden])')", 'the mistake to be named');
  assert.match(await app.run("document.querySelector('dialog [role=alert]').textContent"), /currency/);
  await app.fill('#cc-currency', 'usd');
  // keep only a 65% rate that takes off printing
  await app.run("document.querySelectorAll('dialog fieldset button')[1].click()");
  await app.run("(() => { const f = document.querySelector('dialog fieldset'); const set = (sel, v) => { const el = f.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }; set('input[id$=-name]', '65% deal'); set('input[id$=-rate]', '65'); set('input[id$=-min]', '0.01'); set('input[id$=-max]', ''); })()");
  assert.deepEqual(await audit(app), [], 'the card form passes the accessibility checks');
  await app.click('#cc-save');
  await app.until("!document.querySelector('dialog')", 'the form to close');
  // 0.65 x 10.00 = 6.50, less 4.00 = 2.50, and the shipped 60% rate is no longer offered at KDP
  await app.until("document.querySelector('#calc-format')");
  await app.fill('#calc-format', 'paperback');
  await app.fill('#calc-price', '10.00');
  await app.fill('#calc-printing', '4.00');
  await app.click('#calc-earn');
  await app.until("document.querySelector('#calc-earn-0')", 'the answer');
  const block = "[...document.querySelectorAll('section[aria-labelledby=calc-earn-h] section.card')].find((s) => s.querySelector('h3').textContent.startsWith('Amazon KDP, Amazon.com'))";
  assert.match(await app.run(`${block}.textContent`), /your card.*65% deal\$6\.50Printing cost \$4\.00\$2\.50/);
  assert.doesNotMatch(await app.run(`${block}.textContent`), /60% \(list price/);
  // change it
  await app.run("[...document.querySelectorAll('#calc-rates-h ~ * button, section[aria-labelledby=calc-rates-h] button')].find((b) => /^Change your card/.test(b.getAttribute('aria-label'))).click()");
  await app.until("document.querySelector('dialog #cc-name')", 'the card to open again');
  assert.equal(await app.run("document.querySelector('#cc-name').value"), 'My Amazon KDP, Amazon.com rates');
  await app.fill('#cc-name', 'Renamed deal');
  await app.click('#cc-save');
  await app.until("!document.querySelector('dialog')");
  assert.equal((await app.call('rateCards', {})).find((c) => c.own).name, 'Renamed deal', 'the change was kept');
  // remove it: the shipped card comes back
  await app.run("[...document.querySelectorAll('section[aria-labelledby=calc-rates-h] button')].find((b) => /^Remove your card/.test(b.getAttribute('aria-label'))).click()");
  await app.until("document.querySelector('dialog')", 'the question');
  await app.run("[...document.querySelectorAll('dialog button')].find((b) => b.textContent.trim() === 'Remove').click()");
  await app.until("!document.querySelector('dialog') && !document.querySelector('section[aria-labelledby=calc-rates-h] .chip.check')", 'the card to go');
  assert.equal((await app.call('rateCards', {})).filter((c) => c.own).length, 0);
});

// Match your columns: a made-up report from a store with no reader is read with the columns chosen, imported, and its layout is kept and recognized.
const matchFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-match-')), 'kobo.csv');
const KOBO_HEAD = 'Sale Date,Book Title,ISBN,Country,Quantity,Royalty,Currency';
e2e('Match your columns: choose the store and the columns, see every row accounted for, import, and the next file with the same headings is recognized', async (app) => {
  fs.writeFileSync(matchFile, [KOBO_HEAD, '2026-09-03,Tidewater,9780000000002,US,2,5.98,USD', '2026-09-05,Low Water,9780000000019,US,-1,-2.99,USD', 'Total,,,,1,2.99,'].join('\n'));
  await app.goTo('#/money');
  await app.until("document.querySelector('#match-columns')", 'the Money screen');
  await app.click('#match-columns');
  await app.until("document.querySelector('dialog #mc-store')", 'the columns dialog');
  assert.equal(await app.run("document.querySelector('#mc-royalty').selectedOptions[0].textContent"), 'Royalty', 'the columns are guessed');
  assert.equal(await app.run("document.querySelectorAll('dialog table.sample tbody tr').length"), 3);
  assert.deepEqual(await audit(app), [], 'the dialog passes the accessibility checks');

  // no store chosen yet: said in words
  await app.click('#mc-go');
  await app.until("document.querySelector('dialog [role=alert]')", 'the store to be asked for');
  assert.match(await app.run("document.querySelector('dialog [role=alert]').textContent"), /Choose which store/);
  await app.fill('#mc-store', 'store-kobo');
  await app.click('#mc-go');
  await app.until("document.querySelector('#mc-import')", 'the summary');
  const summary = await app.run("document.querySelector('dialog').textContent");
  assert.match(summary, /Kobo/);
  assert.match(summary, /4 rows in the file/);
  assert.match(summary, /2 new rows to save/);
  assert.match(summary, /headings, empty lines, totals and notes/);
  assert.match(summary, /\$2\.99/, '5.98 less the refund of 2.99');
  assert.match(summary, /no title, so it was taken for a total or a note and left out: row 4/);
  assert.match(summary, /no total of its own/);
  assert.deepEqual(await audit(app), []);
  await app.click('#mc-import');
  await app.until("!document.querySelector('dialog')", 'the import to finish');
  const rows = await app.run("window.desk.call('royalties', { by: ['store'] }).then((r) => r.value.estimated.rows.map((x) => [x.currency, x.earned.amount]))");
  assert.deepEqual(rows, [['USD', '2.99']]);
  assert.equal((await app.call('layouts')).length, 1, 'the columns were kept');

  // next month: the same headings are recognized and filled in
  fs.writeFileSync(matchFile, [KOBO_HEAD, '2026-10-03,Tidewater,9780000000002,US,1,2.99,USD'].join('\n'));
  await app.goTo('#/money');
  await app.until("document.querySelector('#match-columns')");
  await app.click('#match-columns');
  await app.until("document.querySelector('dialog #mc-store')", 'the dialog again');
  assert.match(await app.run("document.querySelector('dialog [role=status]').textContent"), /looks like your layout "Kobo report" for Kobo/);
  assert.equal(await app.run("document.querySelector('#mc-store').value"), 'store-kobo');

  // the store renames a column: it is said, and nothing is guessed
  await app.run("document.querySelector('dialog').close()");
  await app.until("!document.querySelector('dialog')", 'the dialog to go');
  fs.writeFileSync(matchFile, ['Sale Date,Book Title,ISBN,Country,Quantity,Net Royalty,Currency', '2026-11-03,Tidewater,9780000000002,US,1,2.99,USD'].join('\n'));
  await app.click('#match-columns');
  await app.until("document.querySelector('dialog #mc-store')", 'the dialog a third time');
  assert.match(await app.run("document.querySelector('dialog [role=status]').textContent"), /doesn't fit this file any more: no column called "Royalty" \(new: "Net Royalty"\)/);
}, { env: { RTAD_TEST_FILES: JSON.stringify({ columns: matchFile }) } });

// Lulu's sales report, made up from the columns Lulu describes. It has two payees and a date that could be read two ways, so both are asked.
const luluFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-lulu-')), 'lulu.csv');
e2e('a Lulu report asks which payee is you and how its dates are written, then imports only your lines and shows what is paid', async (app) => {
  const { THEM, ME, line, makeLulu } = require('./helpers/make-lulu.cjs');
  fs.writeFileSync(luluFile, makeLulu([
    line({ 'Sale Date': '03/09/2026', 'Paid (y/n)': 'y', 'Payee Revenue': '4.50', 'Converted Revenue': '4.40' }),
    line({ 'Sale Date': '03/09/2026', Payee: THEM, 'Payee Revenue': '1.50' }),
    line({ 'Sale Date': '04/09/2026', 'Reference Number': 'R-2', 'Payee Revenue': '3.00', 'Converted Revenue': '3.10' }),
  ]));
  await app.goTo('#/money');
  await app.until("document.querySelector('#match-columns')", 'the Money screen');
  await app.clickText('Import a report', 'main');
  await app.until("document.querySelector('dialog #report-answer')", 'the questions');
  assert.equal(await app.run("document.querySelector('#report-import').disabled"), true, 'nothing can be imported before they are answered');
  assert.deepEqual(await app.run("[...document.querySelectorAll('dialog fieldset label')].map((l) => l.textContent)"), [`${ME} (2 lines)`, `${THEM} (1 line)`]);
  assert.deepEqual(await audit(app), [], 'the questions pass the accessibility checks');

  await app.click('#report-answer');
  await app.until("document.querySelector('dialog [role=alert]:not([hidden])')", 'the payee to be asked for');
  assert.match(await app.run("document.querySelector('dialog [role=alert]:not([hidden])').textContent"), /Tick the payee that is you/);
  await app.click('#payee-0');
  await app.fill('#report-date-order', 'day-first');
  await app.click('#report-answer');
  await app.until("document.querySelector('#report-import') && !document.querySelector('#report-import').disabled", 'the summary');
  const summary = await app.run("document.querySelector('dialog').textContent");
  assert.match(summary, /Lulu · Sales report/);
  assert.match(summary, /The sales add up to \$7\.50\. This is your share of every sale in the file/);
  assert.match(summary, /1 set aside/);
  assert.match(summary, /Left out as another payee's share: Made-up Illustrator \(1 line\)/);
  assert.match(summary, /marks as paid come to 4\.40 USD/);
  assert.match(summary, /not yet been checked on a real file/);
  assert.deepEqual(await audit(app), [], 'the summary passes the accessibility checks');

  await app.click('#report-import');
  await app.until("!document.querySelector('dialog') && document.querySelector('main section[aria-labelledby=converted]')", 'the import and what Lulu pays');
  const page = await app.run("document.querySelector('main').textContent");
  assert.match(page, /Part paid, says the sales report|Paid, says the sales report/);
  assert.match(await app.run("document.querySelector('main section[aria-labelledby=converted]').textContent"), /USD\$4\.40\$3\.10/);
  const earnings = await app.call('earnings');
  assert.deepEqual(earnings.currencies.map((c) => [c.currency, c.totals.earned.amount, c.totals.paid.amount]), [['USD', '7.50', '4.50']]);
  assert.deepEqual(await audit(app), [], 'the Money screen passes the accessibility checks');
}, { env: { RTAD_TEST_FILES: JSON.stringify({ report: luluFile }) } });

// A Barnes & Noble Press report, made up from the columns its help page lists: two currencies, and one row whose own arithmetic is a cent out.
const bnFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-bn-')), 'bn.xlsx');
e2e('a B&N Press report in two currencies with a row that does not add up says which, and is imported only by someone who says they know', async (app) => {
  const { makeBn, row } = require('./helpers/make-bn.cjs');
  fs.writeFileSync(bnFile, makeBn([
    row({ 'Sale Date': 46279 }),
    row({ 'Sale Date': 46280, 'Selling Currency': 'GBP', 'List Price': 3.99, 'Unit Royalty': 3.1, 'Units Sold': 2, 'Net Units Sold': 2, 'Total Royalty': 6.21 }),
  ]));
  await app.goTo('#/money');
  await app.until("document.querySelector('#match-columns')", 'the Money screen');
  await app.clickText('Import a report', 'main');
  await app.until("document.querySelector('dialog #report-import')", 'the summary');
  const summary = await app.run("document.querySelector('dialog').textContent");
  assert.match(summary, /Barnes & Noble Press · Sales report/);
  assert.match(summary, /The sales add up to \$15\.96\. This is the Total Royalty of every row/);
  assert.match(summary, /does not say what has been paid/);
  assert.match(summary, /another currency \(GBP\)/);
  assert.match(summary, /row 3: 2 net units times the Unit Royalty comes to 6\.20 USD, but Total Royalty says 6\.21/);
  assert.equal(await app.run("document.querySelector('#report-import').disabled"), true);
  assert.deepEqual(await audit(app), [], 'the summary passes the accessibility checks');
  await app.click('dialog #know');
  assert.equal(await app.run("document.querySelector('#report-import').disabled"), false);
  await app.click('#report-import');
  await app.until("!document.querySelector('dialog') && document.querySelector('main .card.problem')", 'the import, still flagged');
  assert.match(await app.run("document.querySelector('main .card.problem').textContent"), /6\.21/);
  const earnings = await app.call('earnings');
  assert.deepEqual(earnings.currencies.map((c) => [c.currency, c.totals.earned.amount, c.totals.paid.amount]), [['USD', '15.96', '0.00']]);
}, { env: { RTAD_TEST_FILES: JSON.stringify({ report: bnFile }) } });

// Reports due: a store whose last imported report ended in September has its October report ready, and the Desk says so.
e2e('the Desk lists a store whose next report is ready to download, and links to where it is imported', async (app) => {
  await app.goTo('#/');
  await app.until("document.querySelector('section[aria-labelledby=due]')", 'Reports due');
  const text = await app.run("document.querySelector('section[aria-labelledby=due]').textContent");
  assert.match(text, /Reports due/);
  assert.match(text, /Kobo: the report for .* is ready to download, since .*The last one you imported ends September 30, 2026/);
  assert.equal(await app.run("document.querySelector('section[aria-labelledby=due] a').getAttribute('href')"), '#/money');
  assert.deepEqual(await audit(app), [], 'the Desk with a report due passes the accessibility checks');
}, {
  seed: async (userData) => {
    const { Library } = require('../src/main/storage/library');
    const library = new Library(path.join(userData, 'library')).open();
    new (require('../src/main/catalog').Catalog)(library).saveBook({ title: 'Tidewater' }); // a library with a book, so the Desk is not the empty welcome
    library.put('report_files', { store_id: 'store-kobo', kind: 'mapped', file_name: 'kobo-september.csv', fingerprint: 'seeded', period_start: '2026-09-01', period_end: '2026-09-30', status: 'accepted', rows_in_file: 1, original: null });
    library.close();
  },
});

// A report with no date and no currency, in the layout of Google Play Books' Sales Summary: tab-separated and saved as UTF-16. It is recognized by its
// headings, and the month and currency it lacks are asked for.
const googleFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-google-')), 'GoogleSalesSummaryReport.csv');
e2e('Match your columns: a Sales Summary report with no date or currency is recognized, and the month and currency are asked for', async (app) => {
  const head = ['Title', 'Author', 'Primary ISBN', 'Country of Sale', 'Units Purchased', 'Units Refunded', 'Net Units Sold', 'Total Publisher Earnings', 'Line of Business'];
  const text = [head, ['A Made-up Book', 'A. Writer', 'GGKEY:MADEUP0001', 'AU', '2', '1', '1', '0.73', 'Audiobook']].map((cells) => cells.map((c) => `"${c}"`).join('\t')).join('\n');
  fs.writeFileSync(googleFile, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]));
  await app.goTo('#/money');
  await app.until("document.querySelector('#match-columns')", 'the Money screen');
  await app.click('#match-columns');
  await app.until("document.querySelector('dialog #mc-store')", 'the dialog');
  assert.match(await app.run("document.querySelector('dialog [role=status]').textContent"), /This is the Google Play Books: Sales Summary report.*no date and no currency/);
  assert.equal(await app.run("document.querySelector('#mc-store').value"), 'store-google-play-books');
  assert.equal(await app.run("Boolean(document.querySelector('#mc-period'))"), true, 'the month is asked for because there is no date column');
  await app.click('#mc-go');
  await app.until("document.querySelector('dialog [role=alert]')", 'the month to be asked for');
  assert.match(await app.run("document.querySelector('dialog [role=alert]').textContent"), /the month it covers/);
  await app.fill('#mc-period', '2026-09');
  await app.fill('#mc-fixed-currency', 'USD');
  await app.click('#mc-go');
  await app.until("document.querySelector('#mc-import')", 'the summary');
  const summary = await app.run("document.querySelector('dialog').textContent");
  assert.match(summary, /every row is put in 2026-09/);
  assert.match(summary, /\$0\.73/);
  assert.deepEqual(await audit(app), []);
  await app.click('#mc-import');
  await app.until("!document.querySelector('dialog')", 'the import');
  assert.equal((await app.run("window.desk.call('royalties', { by: ['month'] }).then((r) => r.value.estimated.rows.length)")), 1);
}, { env: { RTAD_TEST_FILES: JSON.stringify({ columns: googleFile }) } });

// A backup made elsewhere, to restore. The test stops at the question: the restart that follows can't be watched from the page.
const backupToRestore = (() => {
  const { Library } = require('../src/main/storage/library');
  const { Catalog } = require('../src/main/catalog');
  const { createBackup } = require('../src/main/backups');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-made-'));
  const library = new Library(path.join(dir, 'library')).open();
  const catalog = new Catalog(library);
  catalog.saveBook({ title: 'One' });
  catalog.saveBook({ title: 'Two' });
  const made = createBackup(library, path.join(dir, 'out'), { version: '1.0.0-alpha.0' });
  library.close();
  return made.file;
})();
e2e('Preferences: a backup chosen to restore says what is in it and what restoring does, and Cancel changes nothing', async (app) => {
  const mine = await app.call('saveBook', { title: 'Mine' });
  await app.run("void AD.openPreferences('backups')");
  await app.until("document.querySelector('#backup-restore')");
  await app.click('#backup-restore');
  await app.until("document.querySelector('dialog:last-of-type .danger')", 'the question');
  const text = await app.run("document.querySelector('dialog:last-of-type').textContent");
  assert.match(text, /holds 2 books, 0 editions and 0 listings/);
  assert.match(text, /by version 1\.0\.0-alpha\.0/);
  assert.match(text, /not deleted: it is kept in a folder beside it/);
  await app.clickText('Cancel', 'dialog:last-of-type');
  assert.deepEqual((await app.call('books')).map((b) => b.id), [mine.id], 'nothing was changed');
}, { env: { RTAD_TEST_FILES: JSON.stringify({ backupFile: backupToRestore }) } });

e2e('removing an edition from a book page moves it to the Trash, and bringing it back returns it with its listing and price', async (app) => {
  const book = await app.call('saveBook', { title: 'Tidewater' });
  const edition = await app.call('saveEdition', { book_id: book.id, format: 'ebook' });
  const listing = await app.call('saveListing', { edition_id: edition.id, store_id: 'store-kdp', status: 'live' });
  await app.call('setPrice', { listingId: listing.id, marketplace: 'US', currency: 'USD', amount: '4.99', fromDate: '2026-01-01' });
  await app.goTo(`#/book/${book.id}`);
  await app.until("[...document.querySelectorAll('main .editions button')].some((b) => b.textContent.trim() === 'Remove')", 'the edition card');
  await app.clickText('Remove', 'main .editions');
  await app.until("document.querySelector('dialog .danger')", 'the question');
  const asked = await app.run("document.querySelector('dialog').textContent");
  assert.match(asked, /1 listing and prices go with it/);
  assert.match(asked, /waits in the Trash for 30 days/);
  await app.clickText('Move to the Trash', 'dialog');
  await app.until("!document.querySelector('dialog')");
  await app.until("document.querySelector('#nav a[href=\"#/trash\"] .tally')", 'the count beside Trash');
  assert.equal((await app.call('book', { id: book.id })).editions.length, 0);

  await app.goTo('#/trash');
  await app.until("document.querySelector('main .list li')", 'the item in the Trash');
  assert.match(await app.run("document.querySelector('main .list li').textContent"), /Tidewater: ebook.*30 days left/);
  await app.clickText('Bring it back', 'main');
  await app.until("document.querySelector('main .empty')", 'the Trash to be empty again');
  const back = (await app.call('book', { id: book.id })).editions[0];
  assert.equal(back.id, edition.id, 'the same edition');
  assert.equal(back.listings[0].prices[0].amount, '4.99');
});

// Export, from the menu's command: the folder is chosen by the test instead of a dialog.
const exportParent = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-export-'));
e2e('Export Everything puts the library, spreadsheets and reports in a new folder, and says so', async (app) => {
  await app.call('saveBook', { title: 'Tidewater' });
  await app.run('void AD.exportAll()');
  await app.until("/Exported 1 book/.test(document.getElementById('toast').textContent)", 'the message');
  const [made] = fs.readdirSync(exportParent);
  assert.match(made, /^RT Author Desk export \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}$/);
  const json = JSON.parse(fs.readFileSync(path.join(exportParent, made, 'library.json'), 'utf8'));
  assert.deepEqual(json.tables.books.map((b) => b.title), ['Tidewater']);
  assert.ok(fs.existsSync(path.join(exportParent, made, 'csv', 'books.csv')));
}, { env: { RTAD_TEST_FILES: JSON.stringify({ exportFolder: exportParent }) } });

// The first run. These start without the welcome already seen, which every other test does.
const manual = (name, fn) => test(name, { skip: !enabled && 'run npm run test:e2e (or set RTAD_E2E=1) to try the real app', timeout: 90_000 }, fn);
const settingsOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
// The setting is saved a moment after the dialog closes, so wait for it rather than guessing.
const welcomedIn = async (dir) => {
  for (let i = 0; i < 40; i += 1) {
    try { if (settingsOf(dir).welcomed === true) return true; } catch { /* not written yet */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
};
const choose = (title) => `[...document.querySelectorAll('dialog button.choice')].find((b) => b.querySelector('strong').textContent === ${JSON.stringify(title)}).click()`;
const welcomeOpen = "[...document.querySelectorAll('dialog h2')].some((h) => h.textContent === 'Welcome to RT Author Desk')";

manual('a new library is welcomed once, with three ways to begin, and starting a catalog opens the first book', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-first-'));
  let app = await launch({ userData: dir, welcome: true });
  try {
    await app.until(welcomeOpen, 'the welcome');
    const choices = await app.run("[...document.querySelectorAll('dialog button.choice strong')].map((b) => b.textContent)");
    assert.deepEqual(choices, ['Start my own catalog', 'Bring in my books from a file', 'Look around a made-up catalog first']);
    await app.run(choose('Start my own catalog'));
    await app.until("document.querySelector('dialog #f-title')", 'the Add a book form');
    assert.equal(await welcomedIn(dir), true);
    assert.deepEqual(app.problems, []);
  } finally {
    await app.close();
  }
  // The next time, nothing is said.
  app = await launch({ userData: dir, welcome: true });
  try {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    assert.equal(await app.run(welcomeOpen), false, 'not welcomed twice');
  } finally {
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

manual('closing the welcome without choosing counts, and a library that already has books is never welcomed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-first-'));
  let app = await launch({ userData: dir, welcome: true });
  try {
    await app.until(welcomeOpen);
    await app.clickText("I'll look around myself", 'dialog');
    await app.until('!document.querySelector("dialog")');
    assert.equal(await welcomedIn(dir), true);
  } finally {
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // A copy of the app that already holds someone's books (an earlier test build, say) is left alone, and not welcomed later either.
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-first-'));
  const { Library } = require('../src/main/storage/library');
  const { Catalog } = require('../src/main/catalog');
  const library = new Library(path.join(old, 'library')).open();
  new Catalog(library).saveBook({ title: 'Already here' });
  library.close();
  app = await launch({ userData: old, welcome: true });
  try {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(await app.run(welcomeOpen), false);
    await app.until("document.querySelector('main .card')", 'the Desk');
    assert.equal(await welcomedIn(old), true, 'marked, so it can never turn up later');
  } finally {
    await app.close();
    fs.rmSync(old, { recursive: true, force: true });
  }
});

test('the welcome fits in the window, buttons and all, at the usual size and the smallest, in every theme, look, font and text size', { skip: !enabled && 'run npm run test:e2e (or set RTAD_E2E=1) to try the real app', timeout: 300_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-first-'));
  const app = await launch({ userData: dir, welcome: true });
  try {
    await app.until(welcomeOpen);
    const { THEME_LIST, SURFACES, UI_FONTS, DEFAULT_SETTINGS, LIMITS } = require('../src/shared/themes');
    const themes = THEME_LIST.themes.map((t) => t.id);
    const usual = { ...DEFAULT_SETTINGS, theme: themes[0] };
    const looks = [
      ...THEME_LIST.themes.flatMap(({ id: theme, tone }) => Object.keys(SURFACES).map((surface) => ({ ...usual, theme, themeMode: tone, surface }))),
      ...Object.keys(UI_FONTS).map((uiFont) => ({ ...usual, uiFont })),
    ];
    // The page inside the default 1200x800 window and inside the 720x480 smallest one, less a Windows frame, title bar and menu bar.
    for (const [width, height] of [[1184, 741], [704, 421]]) {
      await app.viewport(width, height);
      for (const textSize of [DEFAULT_SETTINGS.textSize, 18, LIMITS.textSize[1]]) {
        const wrong = await app.run(`(async () => {
          const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
          const wrong = [];
          for (const look of ${JSON.stringify(looks.map((look) => ({ ...look, textSize })))}) {
            AD.applyLook(look);
            await document.fonts.ready;
            await new Promise((resolve) => setTimeout(resolve)); // the dialog lays itself out again when the look changes
            const say = (what) => wrong.push([look.theme, look.surface, look.uiFont, what].join(' / '));
            if (dialog.scrollHeight > dialog.clientHeight) say('scrolls down: needs ' + dialog.scrollHeight + 'px, has ' + dialog.clientHeight);
            if (dialog.scrollWidth > dialog.clientWidth) say('scrolls sideways');
            const box = dialog.getBoundingClientRect();
            if (box.top < 0 || box.left < 0 || box.right > innerWidth || box.bottom > innerHeight) say('the dialog reaches outside the window');
            const buttons = [...dialog.querySelectorAll('button')].filter((b) => b.checkVisibility());
            if (buttons.length !== 4) say(buttons.length + ' of the 4 buttons are showing');
            for (const el of [...dialog.querySelectorAll('h2, p, strong, span, button')].filter((e) => e.checkVisibility())) {
              const r = el.getBoundingClientRect();
              if (r.top < box.top || r.left < box.left || r.right > box.right || r.bottom > box.bottom) say('cut off: ' + el.textContent.slice(0, 50));
            }
          }
          return wrong;
        })()`);
        assert.deepEqual(wrong.slice(0, 8), [], `${width}x${height}, text ${textSize}px: ${wrong.length} problems`);
      }
    }
    // Fitting is no excuse for saying less when there is room.
    await app.viewport(1184, 741);
    await app.run(`AD.applyLook(${JSON.stringify(usual)})`);
    assert.equal(await app.run("[...document.querySelectorAll('dialog[open] .lead, dialog[open] .note, dialog[open] .choice span')].filter((e) => e.checkVisibility()).length"), 5, 'at the usual size, every word is there');
    assert.deepEqual(app.problems, []);
  } finally {
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

manual('the welcome can start the tour of a made-up catalog, and leaving the tour puts the empty library back', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-first-'));
  const app = await launch({ userData: dir, welcome: true });
  try {
    await app.until(welcomeOpen);
    await app.run(choose('Look around a made-up catalog first'));
    await app.until("document.querySelector('.tour') && document.querySelector('.bar')", 'the tour and the bar that says where you are');
    assert.match(await app.run("document.querySelector('.bar').textContent"), /A made-up catalog/);
    assert.equal((await app.call('books')).length, 3);
    await app.clickText('Leave it', '.bar');
    await app.until("!document.querySelector('.bar')", 'the made-up catalog to go');
    assert.equal((await app.call('books')).length, 0, 'the real library was never touched');
    assert.equal(fs.existsSync(path.join(dir, 'sample-library')), false, 'and the sample library is thrown away');
  } finally {
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

e2e('someone is credited on an edition, a store\'s credits are written down, and the one it leaves out is pointed out', async (app) => {
  const book = await app.call('saveBook', { title: 'Tidewater' });
  const edition = await app.call('saveEdition', { book_id: book.id, format: 'ebook' });
  const kdp = await app.call('saveListing', { edition_id: edition.id, store_id: 'store-kdp', status: 'live' });
  await app.call('saveListing', { edition_id: edition.id, store_id: 'store-kobo', status: 'live' });
  await app.goTo(`#/book/${book.id}`);
  await app.until("[...document.querySelectorAll('main button')].some((b) => b.textContent.trim() === 'Credit someone')", 'the credits section');

  // A person is made right in the credit form, as a series is in the book form.
  await app.clickText('Credit someone', 'main');
  await app.until("document.querySelector('dialog #f-person_id')");
  await app.fill('#f-person_id', '__new__');
  await app.fill('#f-person_id-new', 'Made-up Editor');
  await app.fill('#f-role', 'editor');
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog')", 'the form to close');
  await app.until("document.querySelector('main .editions')?.textContent.includes('Made-up Editor')", 'the credit to show');
  const [credit] = (await app.call('book', { id: book.id })).editions[0].credits;
  assert.deepEqual([credit.person_name, credit.role], ['Made-up Editor', 'editor']);
  assert.equal((await app.call('clashes')).length, 0, 'nothing is written down yet, so nothing is wrong');

  // One store shows the editor. Then Kobo is opened from the grid, and written down as showing no one.
  await app.call('setListingCredits', { listingId: kdp.id, creditIds: [credit.id] });
  await app.goTo(`#/book/${book.id}`);
  await app.until("document.querySelectorAll('.cellbtn').length >= 2");
  await app.run("[...document.querySelectorAll('.cellbtn')].find((b) => /Kobo/.test(b.getAttribute('aria-label')))?.click()");
  await app.until("document.querySelector('dialog')?.textContent.includes('Credits shown here')", 'the store\'s square');
  assert.match(await app.run("document.querySelector('dialog').textContent"), /Not written down yet/);
  await app.clickText('Write down what it shows', 'dialog');
  await app.until("document.querySelectorAll('dialog').length === 2 && document.querySelector('dialog:last-of-type input[type=checkbox]')", 'the tick list');
  assert.equal(await app.run("document.querySelector('dialog:last-of-type input[type=checkbox]').checked"), false, 'nothing ticked for you');
  await app.run("document.querySelector('dialog:last-of-type form').requestSubmit()");
  await app.until("document.querySelectorAll('dialog').length === 0", 'the dialogs to close');
  const [clash] = await app.call('clashes');
  assert.equal(clash.kind, 'credits-differ');
  assert.match(clash.title, /leaves Made-up Editor \(editor\) off Kobo/);
  await app.goTo(`#/book/${book.id}`);
  await app.until("document.querySelector('main')?.textContent.includes('1 clash on this book')", 'the clash on the book');

  // The person is in the list on the Names page, and can't be removed while credited.
  await app.goTo('#/names');
  await app.until("document.querySelector('#people')", 'the People section');
  assert.match(await app.run("document.querySelector('#people').closest('section').textContent"), /Made-up Editor · Editor, Tidewater: ebook/);
  await app.run("[...document.querySelectorAll('#people ~ ul button, section[aria-labelledby=people] button')].find((b) => b.textContent.trim() === 'Remove').click()");
  await app.until("document.getElementById('toast') && !document.getElementById('toast').hidden", 'a message');
  assert.match(await app.run("document.getElementById('toast').textContent"), /credited on 1 edition/);
});

// ---- Go to, and the commands in the menus ----

const paletteRows = (app) => app.run("[...document.querySelectorAll('#palette-list li[role=option]')].map((li) => ({ label: li.querySelector('.pi-label')?.textContent ?? li.textContent, detail: li.querySelector('.pi-detail')?.textContent ?? '', selected: li.getAttribute('aria-selected') }))");
const openPalette = async (app, keys = { ctrl: true }) => {
  await app.key('k', keys);
  await app.until("document.querySelector('dialog#palette[open]') && document.activeElement?.id === 'palette-input'", 'Go to to open with its box ready');
};

e2e('Ctrl+K opens Go to, a few letters find a screen or a book, Enter goes there, and Escape puts you back where you were', async (app) => {
  const book = await app.call('saveBook', { title: 'Tidewater' });
  await app.call('saveBook', { title: 'Low Water' });
  await app.run("document.querySelector('#nav a[href=\"#/books\"]').focus()");
  await openPalette(app);
  assert.equal(await app.run("document.querySelector('#palette-input').getAttribute('role')"), 'combobox');
  const screens = await app.run('window.ADScreens.SCREENS.length'); // every screen in the sidebar, and the two books
  await app.until(`document.querySelectorAll('#palette-list li').length === ${screens + 2}`, 'every screen and two books');
  let rows = await paletteRows(app);
  assert.deepEqual(rows.slice(0, 3).map((r) => r.label), ['Desk', 'Books', 'Audiobooks'], 'screens first, in the sidebar\'s order');
  assert.equal(rows.at(-1).detail, 'Book');

  // Arrow keys move the choice, and the box says which one (for a screen reader) as well as showing it.
  await app.key('ArrowDown');
  assert.equal(await app.run("document.querySelector('#palette-input').getAttribute('aria-activedescendant')"), 'palette-opt-1');
  assert.equal(await app.run("document.querySelector('#palette-opt-1').getAttribute('aria-selected')"), 'true');
  await app.key('ArrowUp');
  assert.equal(await app.run("document.querySelector('#palette-opt-0').getAttribute('aria-selected')"), 'true');

  await app.fill('#palette-input', 'tide');
  rows = await paletteRows(app);
  assert.deepEqual([rows[0].label, rows[0].detail], ['Tidewater', 'Book']);
  await app.key('Enter');
  await app.until(`location.hash === '#/book/${book.id}'`, 'the book to open');
  assert.equal(await app.run("Boolean(document.querySelector('dialog#palette'))"), false, 'Go to closes when you have gone');

  await openPalette(app);
  await app.fill('#palette-input', 'cal');
  assert.equal((await paletteRows(app))[0].label, 'Calendar');
  await app.key('Enter');
  await app.until("location.hash === '#/calendar'");

  // Escape closes it and puts you back on what you were on, with nothing changed.
  await app.run("document.querySelector('#nav a[href=\"#/isbns\"]').focus()");
  await openPalette(app);
  await app.fill('#palette-input', 'zzzz');
  assert.match((await paletteRows(app))[0].label, /Nothing matches/);
  await app.key('Escape');
  await app.until("!document.querySelector('dialog#palette')");
  assert.equal(await app.run("document.activeElement.getAttribute('href')"), '#/isbns');
  assert.equal(await app.run('location.hash'), '#/calendar');
});

e2e('Go to runs a command by name: > lists the menu commands with where each is and its shortcut, and running one does it', async (app) => {
  await openPalette(app, { ctrl: true, shift: true });
  assert.equal(await app.run("document.querySelector('#palette-input').value"), '>', 'Find a Command starts with the >');
  await app.until("document.querySelectorAll('#palette-list li').length > 30", 'the commands to arrive');
  const everything = await paletteRows(app);
  const find = (rows, label) => rows.find((r) => r.label === label);
  assert.equal(find(everything, 'New Book…').detail, 'File  ·  Ctrl+N');
  assert.equal(find(everything, 'Go to…').detail, 'View  ·  Ctrl+K');
  assert.equal(find(everything, 'Books').detail, 'View › Screens  ·  Ctrl+2');
  assert.equal(find(everything, 'Help Center').detail, 'Help  ·  F1');
  assert.equal(find(everything, 'Colour-safe Colours').detail, 'View  ·  Off');
  assert.equal(find(everything, 'Solid').detail, 'View › Look  ·  Current');
  assert.equal(find(everything, 'Auto (follow the system)').detail, 'View › Theme  ·  Current');
  assert.ok(!everything.some((r) => /^(Quit|Copy|Paste|Undo)$/.test(r.label)), 'standard items are not offered');

  // A theme, by name: it changes at once, and is kept.
  await app.fill('#palette-input', '>forest');
  assert.deepEqual([(await paletteRows(app))[0].label, (await paletteRows(app))[0].detail], ['Forest', 'View › Theme']);
  await app.key('Enter');
  await app.until("document.documentElement.dataset.theme === 'forest-light'", 'the page to take the colour');
  assert.equal((await app.run('window.desk.settings()')).theme, 'forest-light');

  // The words of the menu help too: "theme parchment" finds Parchment under Theme.
  await openPalette(app);
  await app.fill('#palette-input', '>theme parchment');
  const parchment = await paletteRows(app);
  assert.equal(parchment[0].label, 'Parchment');
  await app.key('Enter');
  await app.until("document.documentElement.dataset.theme === 'sepia'");

  // Something that is on or off says which, and running it flips it.
  await openPalette(app);
  await app.fill('#palette-input', '>colour-safe');
  assert.equal((await paletteRows(app))[0].detail, 'View  ·  Off');
  await app.key('Enter');
  await app.until("document.documentElement.dataset.colors === 'safe'", 'colour-safe to come on');
  await openPalette(app);
  await app.fill('#palette-input', '>colour-safe');
  assert.equal((await paletteRows(app))[0].detail, 'View  ·  On');
  await app.key('Escape');

  // A look, by name.
  await openPalette(app);
  await app.fill('#palette-input', '>metallic');
  assert.deepEqual([(await paletteRows(app))[0].label, (await paletteRows(app))[0].detail], ['Metallic', 'View › Look']);
  await app.key('Enter');
  await app.until("document.documentElement.dataset.surface === 'metallic'", 'Metallic to come on');

  // A command that opens something opens it.
  await openPalette(app);
  await app.fill('#palette-input', '>new book');
  assert.equal((await paletteRows(app))[0].label, 'New Book…');
  await app.key('Enter');
  await app.until("document.querySelector('dialog #f-title')", 'the Add a book form');
});

// ---- Preferences is a window: sections down the left, sized to what is showing, closed by Escape or a click outside, the focus in and back ----
const prefsState = `(() => {
  const d = document.querySelector('dialog#preferences');
  if (!d) return null;
  const r = d.getBoundingClientRect();
  return { open: d.open, tabs: [...d.querySelectorAll('[role=tab]')].map((t) => t.textContent), selected: d.querySelector('[role=tab][aria-selected=true]')?.id,
    shown: [...d.querySelectorAll('[role=tabpanel]')].filter((p) => !p.hidden).map((p) => p.id), height: r.height, width: r.width, left: r.left, top: r.top, right: r.right, bottom: r.bottom,
    focus: document.activeElement.id, heading: d.querySelector('.prefs-pane:not([hidden]) h3')?.textContent };
})()`;

e2e('Preferences lists its sections down one side and shows one at a time, with the keys of a list of tabs, and the focus goes into the window on the section showing', async (app) => {
  await app.run("document.getElementById('tb-prefs').focus()");
  await app.key('Enter');
  await app.until("document.querySelector('dialog#preferences[open]')", 'Preferences');
  let state = await app.run(prefsState);
  assert.deepEqual(state.tabs, ['Appearance', 'Backups', 'Updates', 'Claude', 'App Link']);
  assert.deepEqual([state.selected, state.shown, state.heading], ['prefs-tab-appearance', ['prefs-pane-appearance'], 'Appearance']);
  assert.equal(state.focus, 'prefs-tab-appearance', 'the focus is in the window, on the chosen section');
  assert.equal(await app.run("document.querySelector('dialog#preferences').getAttribute('aria-labelledby')"), 'prefs-title');
  assert.equal(await app.run("document.querySelector('#prefs-title').textContent"), 'Preferences');
  // Down and Up walk the list, Home and End go to its ends, and each shows its section.
  await app.key('ArrowDown');
  state = await app.run(prefsState);
  assert.deepEqual([state.selected, state.shown, state.focus, state.heading], ['prefs-tab-backups', ['prefs-pane-backups'], 'prefs-tab-backups', 'Backups']);
  await app.key('End');
  assert.equal((await app.run(prefsState)).selected, 'prefs-tab-applink');
  await app.key('ArrowDown');
  assert.equal((await app.run(prefsState)).selected, 'prefs-tab-appearance', 'past the end comes round');
  await app.key('ArrowUp');
  assert.equal((await app.run(prefsState)).selected, 'prefs-tab-applink');
  await app.key('Home');
  assert.equal((await app.run(prefsState)).selected, 'prefs-tab-appearance');
  // Only the section showing is in the tab order, and Tab goes from the list into it.
  assert.equal(await app.run("[...document.querySelectorAll('#preferences .prefs-pane[hidden] :is(button, input, select, a[href])')].filter((el) => el.tabIndex >= 0 && el.getClientRects().length).length"), 0, 'what is not showing cannot be reached');
  await app.key('Tab');
  assert.ok(await app.run("document.activeElement.closest('#prefs-pane-appearance') !== null"), 'Tab goes from the list into the section');
  // Clicking a section works as well.
  await app.click('#prefs-tab-updates');
  assert.deepEqual((await app.run(prefsState)).shown, ['prefs-pane-updates']);
  assert.equal(await app.run("document.querySelector('#pref-updates').checked"), true);
  await app.key('Escape');
});

e2e('Preferences keeps one size whichever section is showing, so the tabs stay put, and a long section scrolls on the right', async (app) => {
  await app.run('void AD.openPreferences()');
  await app.until("document.querySelector('dialog#preferences[open]')", 'Preferences');
  const heights = {};
  for (const id of ['appearance', 'backups', 'updates', 'claude', 'applink']) {
    await app.click(`#prefs-tab-${id}`);
    heights[id] = (await app.run(prefsState)).height;
  }
  assert.deepEqual(new Set(Object.values(heights)).size, 1, `every section gives the same height: ${JSON.stringify(heights)}`);
  // A small app window: the window keeps inside it, and the section scrolls on its own.
  await app.viewport(900, 520);
  await app.click('#prefs-tab-backups');
  const small = await app.run(`(() => { const d = document.querySelector('dialog#preferences'), r = d.getBoundingClientRect(), p = document.querySelector('.prefs-panes');
    return { inside: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, scrolls: p.scrollHeight > p.clientHeight, footVisible: document.querySelector('#prefs-done').getBoundingClientRect().bottom <= innerHeight, wholeScrolls: d.scrollHeight > d.clientHeight + 1 }; })()`);
  assert.deepEqual(small, { inside: true, scrolls: true, footVisible: true, wholeScrolls: false });
  await app.run("document.querySelector('#preferences').close()");
});

e2e('Preferences, About, Help and Theme are one size, taken from the app window, small or large', async (app) => {
  const windows = [['void AD.openPreferences()', 'dialog#preferences'], ['void AD.openAbout()', 'dialog#about'], ['void AD.openHelp()', 'dialog.help-dialog']];
  for (const [width, height] of [[1600, 950], [900, 520]]) {
    await app.viewport(width, height);
    const sizes = [];
    for (const [open, selector] of windows) {
      await app.run(open);
      await app.until(`document.querySelector('${selector}[open]')`, selector);
      sizes.push(await app.run(`(() => { const d = document.querySelector('${selector}'), r = d.getBoundingClientRect();
        return { width: Math.round(r.width), height: Math.round(r.height), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, sideways: d.scrollWidth > d.clientWidth + 1 }; })()`));
      await app.run(`document.querySelector('${selector}').close()`);
      await app.until(`!document.querySelector('${selector}[open]')`, `${selector} to close`);
    }
    await app.click('#theme-button');
    await app.until("document.querySelector('#theme-pop:popover-open')", 'the theme pop-up');
    sizes.push(await app.run(`(() => { const d = document.querySelector('#theme-pop'), r = d.getBoundingClientRect();
      return { width: Math.round(r.width), height: Math.round(r.height), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, sideways: d.scrollWidth > d.clientWidth + 1 }; })()`));
    await app.click('#tb-close');
    await app.until("!document.querySelector('#theme-pop:popover-open')", 'Close to shut the theme pop-up');
    assert.deepEqual(sizes[3], sizes[0], `Theme at ${width} by ${height}: ${JSON.stringify(sizes)}`);
    assert.deepEqual(sizes[1], sizes[0], `About at ${width} by ${height}: ${JSON.stringify(sizes)}`);
    assert.deepEqual(sizes[2], sizes[0], `Help at ${width} by ${height}: ${JSON.stringify(sizes)}`);
    assert.equal(sizes[0].inside && !sizes[0].sideways, true, JSON.stringify(sizes[0]));
    assert.ok(sizes[0].width >= width * 0.8 && sizes[0].height >= height * 0.8, `it fills the window: ${JSON.stringify(sizes[0])} in ${width} by ${height}`);
  }
});

e2e('Preferences closes on Escape, on Done, on the cross and on a click outside it, and the focus goes back to the button that opened it', async (app) => {
  const open = async () => {
    await app.run("document.getElementById('tb-prefs').focus()");
    await app.key('Enter');
    await app.until("document.querySelector('dialog#preferences[open]')", 'Preferences');
  };
  const gone = async (how) => {
    await app.until("!document.querySelector('dialog#preferences')", `Preferences to close with ${how}`);
    assert.equal(await app.run('document.activeElement.id'), 'tb-prefs', `with ${how}, the focus is back on the button that opened it`);
  };
  await open(); await app.key('Escape'); await gone('Escape');
  await open(); await app.click('#prefs-done'); await gone('Done');
  await open(); await app.click('#prefs-x'); await gone('the cross');
  // A click on the dim part outside the window.
  await open();
  const { left, top } = await app.run(prefsState);
  assert.ok(left > 8 && top > 8, 'there is room outside the window to click in');
  await app.mouse([4, 4]);
  await gone('a click outside');
  // A click inside does nothing of the kind, whatever it lands on.
  await open();
  const inside = await app.run(`(() => { const r = document.querySelector('.prefs-panes').getBoundingClientRect(); return [Math.round(r.left + r.width - 6), Math.round(r.top + 6)]; })()`);
  await app.mouse(inside);
  assert.equal(await app.run("Boolean(document.querySelector('dialog#preferences[open]'))"), true, 'a click inside leaves it open');
  // Pressing inside and letting go outside (dragging a slider past the edge, or through some text) is not a click outside.
  await app.mouse(inside, [4, 4]);
  assert.equal(await app.run("Boolean(document.querySelector('dialog#preferences[open]'))"), true, 'a press inside that ends outside leaves it open');
  await app.key('Escape');
  await gone('Escape again');
});

e2e('Preferences: what is typed in the one field that is saved only when it is left (how many backups to keep) is saved however the window closes', async (app) => {
  const typed = async (how, value, close) => {
    await app.run("void AD.openPreferences('backups')");
    await app.until("document.querySelector('dialog#preferences[open] #pref-backup-keep')", 'Backups');
    await app.run(`(() => { const el = document.querySelector('#pref-backup-keep'); el.focus(); el.value = ${JSON.stringify(String(value))}; })()`); // typed, and not yet left
    assert.notEqual((await app.run('window.desk.settings()')).backupKeep, value, `${how}: not saved before it is left`);
    await close();
    await app.until(`!document.querySelector('dialog#preferences')`, `${how}: Preferences to close`);
    for (let i = 0; i < 40 && (await app.run('window.desk.settings()')).backupKeep !== value; i += 1) await new Promise((r) => setTimeout(r, 100));
    assert.equal((await app.run('window.desk.settings()')).backupKeep, value, `${how}: what was typed was saved`);
  };
  await typed('Escape', 7, () => app.key('Escape'));
  await typed('Done', 8, () => app.click('#prefs-done'));
  await typed('the cross', 9, () => app.click('#prefs-x'));
  await typed('a click outside', 11, () => app.mouse([4, 4]));
  // Nothing typed, or something that is not a number: the setting keeps what it had.
  await app.run("void AD.openPreferences('backups')");
  await app.until("document.querySelector('dialog#preferences[open] #pref-backup-keep')", 'Backups');
  await app.run("(() => { const el = document.querySelector('#pref-backup-keep'); el.focus(); el.value = ''; })()");
  await app.key('Escape');
  await app.until('!document.querySelector("dialog#preferences")', 'Preferences to close');
  assert.equal((await app.run('window.desk.settings()')).backupKeep, 11, 'an empty field does not change it');
});

// The suite's picker (v0.7.0) draws radio buttons in three groups, named Colours, Look and Typeface. These read and press them.
const GROUP = (host, group) => `#${host} [role=radiogroup][aria-label="${group}"]`;
const CHOSEN = (host, group) => `document.querySelector('${GROUP(host, group)} [aria-checked=true]')?.dataset.value`;
const OPTION = (host, group, value) => `${GROUP(host, group)} [data-value="${value}"]`;

e2e('Preferences shows the settings that were saved, in every section, and Help Center and Customize Theme still open from it', async (app) => {
  await app.run("window.desk.saveSettings({ theme: 'sepia', surface: 'metallic', colorSafe: true, uiFont: 'atkinson', textSize: 18, backupEvery: 'week', backupKeep: 14, autoUpdate: false }).then(() => true)");
  await app.run('void AD.openPreferences()');
  await app.until("document.querySelector('dialog#preferences[open] #pref-picker [role=radiogroup]')", 'Preferences');
  const value = (selector) => app.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el.type === 'checkbox' ? el.checked : el.dataset.value ?? el.value; })()`); // a list of themes keeps the one in use as data-value
  assert.deepEqual([await app.run(CHOSEN('pref-picker', 'Colours')), await app.run(CHOSEN('pref-picker', 'Look')), await value('#pref-safe'), await app.run(CHOSEN('pref-picker', 'Typeface')), await value('#pref-size')], ['parchment', 'metallic', true, 'atkinson', '18']);
  assert.equal(await app.run(CHOSEN('pref-picker', 'Light, dark or auto')), 'light', 'a theme saved by itself keeps its own light or dark');
  assert.deepEqual([await value('#pref-backup-every'), await value('#pref-backup-keep'), await value('#pref-updates')], ['week', '14', false]);
  // Every setting that was there is still there, in some section, with the words it had.
  const ids = await app.run("[...document.querySelectorAll('#preferences [id^=pref-], #preferences #backup-choose, #preferences #backup-now, #preferences #backup-restore, #preferences #export-all')].map((el) => el.id).sort()");
  for (const id of ['pref-applink', 'pref-backup-every', 'pref-backup-keep', 'pref-customize', 'pref-picker', 'pref-safe', 'pref-size', 'pref-updates', 'backup-choose', 'backup-now', 'backup-restore', 'export-all', 'pref-usual']) {
    assert.ok(ids.includes(id), `${id} is still in Preferences`);
  }
  // Help Center opens from the window, and closes it.
  await app.click('#prefs-help');
  await app.until("document.querySelector('dialog#help[open]') && !document.querySelector('dialog#preferences')", 'the Help Center');
});

e2e('a change made from the View menu reaches Preferences while it is open, and F1 opens the Help Center', async (app) => {
  await app.run('void AD.openPreferences()');
  await app.until("document.querySelector('dialog#preferences #pref-picker [role=radiogroup]')", 'Preferences to open');
  assert.equal(await app.run(CHOSEN('pref-picker', 'Light, dark or auto')), 'auto');
  assert.equal(await app.run('window.desk.runCommand("theme-parchment")'), true);
  await app.until(`${CHOSEN('pref-picker', 'Colours')} === 'parchment'`, 'Preferences to follow the menu');
  assert.equal(await app.run('window.desk.runCommand("colour-safe")'), true);
  await app.until("document.querySelector('#pref-safe').checked", 'colour-safe to show as on');
  assert.equal(await app.run('window.desk.runCommand("no-such-command")'), false);
  await app.run("document.querySelector('dialog#preferences').close()");
  await app.key('F1');
  await app.until("document.querySelector('dialog#help[open]')", 'the Help Center to open on F1');
});

// ---- About ----

e2e('About shows the icon, the name and version, the four links and the legal ones, the versions and the copyright, and copies the details', async (app) => {
  assert.equal(await app.run('window.desk.runCommand("about")'), true, 'About is a command in the Help menu');
  await app.until("document.querySelector('dialog#about[open]')", 'About to open');
  assert.equal(await app.run("document.activeElement.id"), 'about-done', 'the focus is on the way out');
  assert.equal(await app.run("document.querySelector('dialog#about').getAttribute('aria-labelledby')"), 'about-title');
  assert.equal(await app.run("document.querySelector('#about-title').textContent"), 'RT Author Desk');
  assert.match(await app.run("document.querySelector('.about-version').textContent"), /^Version \d+\.\d+\.\d+/);
  assert.equal(await app.run("document.querySelector('.about-logo').complete && document.querySelector('.about-logo').naturalWidth > 0"), true, 'the icon is drawn');

  const links = await app.run("[...document.querySelectorAll('#about a')].map((a) => ({ label: a.firstChild.textContent, url: a.href, target: a.target, rel: a.rel, said: a.textContent }))");
  assert.deepEqual(links.map((l) => l.label), ['Website', 'What’s new in this version', 'Report a problem or suggest a feature', 'Source code', 'License', 'Open-source notices']);
  for (const link of links) {
    assert.match(link.url, /^https:\/\/(github\.com\/neogentrics\/rt-author-desk|recontowers\.com\/projects\/)/);
    assert.equal(link.target, '_blank');
    assert.match(link.rel, /noopener/);
    assert.match(link.said, /opens in your browser/, 'a screen reader is told');
  }
  const [, notes] = links;
  const { version } = await app.run('window.desk.info()');
  assert.ok(notes.url.endsWith(`/releases/tag/v${version}`), 'the notes are for this version');
  assert.equal((await app.run("[...document.querySelectorAll('.about-links li span:not(.visually-hidden)')].map((s) => s.textContent)")).length, 4, 'each of the four says where it goes');

  const tech = await app.run("document.querySelector('.about-tech').textContent");
  assert.match(tech, /Electron \d+\.\d+/);
  assert.match(tech, /Chromium \d+/);
  assert.match(tech, /Node \d+/);
  assert.match(await app.run("document.querySelector('.about-legal').textContent"), new RegExp(`© ${new Date().getFullYear()} Recon Towers\\. All rights reserved\\.`));

  // Support us: a button, not a link, so the call it makes is caught here rather than opening a browser on the test machine.
  assert.equal(await app.run("document.querySelector('#about-support').firstChild.textContent"), 'Support us on Patreon');
  await app.run('window.__opened = []; window.__open = window.open; window.open = (url, target) => { window.__opened.push([url, target]); return null; }');
  await app.click('#about-support');
  assert.deepEqual(await app.run('window.__opened'), [['https://www.patreon.com/ReconTowersSoftware', '_blank']]);
  await app.run('window.open = window.__open');
  await app.click('#about-copy');
  await app.until("document.getElementById('toast') && !document.getElementById('toast').hidden && /copied/.test(document.getElementById('toast').textContent)", 'the copied message');
  const copied = (await app.run('window.desk.copyDetails()')).value;
  assert.match(copied, /^RT Author Desk \d+\.\d+\.\d+.*\nElectron \d+.* · Chromium \d+.* · Node \d+.*\n(Windows|macOS|Linux) \S+ \(\w+\)$/);

  await app.key('Escape');
  await app.until("!document.querySelector('dialog#about')", 'Escape to close it');
});

e2e('About says portable when this is the portable build, and the Help menu\'s About opens it', async (app) => {
  await app.run('window.desk.runCommand("about")');
  await app.until("document.querySelector('dialog#about[open]')");
  assert.match(await app.run("document.querySelector('.about-version').textContent"), /^Version \d+\.\d+\.\d+ \(portable\)$/);
  assert.match((await app.run('window.desk.copyDetails()')).value, /^RT Author Desk \d+\.\d+\.\d+ \(portable\)\n/);
}, { env: { PORTABLE_EXECUTABLE_DIR: '/tmp/somewhere' } });

// ---- The toolbar ----

e2e('the toolbar has icon buttons, each with a name for a screen reader and for hover, and each does what its name says', async (app) => {
  const buttons = await app.run("[...document.querySelectorAll('#toolbar > .tb-group button')].map((b) => ({ id: b.id, name: b.getAttribute('aria-label') || b.textContent.trim(), title: b.title, icon: Boolean(b.querySelector('svg[aria-hidden=\"true\"]')) }))");
  assert.deepEqual(buttons, [
    { id: 'tb-goto', name: 'Go to a screen, a book or a command', title: 'Go to a screen, a book or a command (Ctrl+K)', icon: true },
    { id: 'tb-new', name: 'New Book', title: 'New Book (Ctrl+N)', icon: true },
    { id: 'tb-import', name: 'Bring in books from a file', title: 'Bring in books from a file (Ctrl+Shift+I)', icon: true },
    { id: 'theme-button', name: 'Theme and look', title: 'Theme and look', icon: true },
    { id: 'tb-prefs', name: 'Preferences', title: 'Preferences (Ctrl+,)', icon: true },
    { id: 'tb-help', name: 'Help Center', title: 'Help Center (F1)', icon: true },
  ]);
  assert.equal(await app.run("document.getElementById('toolbar').getAttribute('aria-label')"), 'Common commands');

  await app.click('#tb-goto');
  await app.until("document.querySelector('dialog#palette[open]')", 'Go to');
  await app.key('Escape');
  await app.click('#tb-new');
  await app.until("document.querySelector('dialog #f-title')", 'the New Book form');
  await app.run("document.querySelector('dialog').close()");
  await app.click('#tb-prefs');
  await app.until("document.querySelector('dialog#preferences')", 'Preferences');
  await app.run("document.querySelector('dialog#preferences').close()");
  await app.click('#tb-help');
  await app.until("document.querySelector('dialog#help')", 'the Help Center');
  await app.run("document.querySelector('dialog#help').close()");
  await app.run("window.__asked = 0; AD.importBooks = () => { window.__asked += 1; }");
  await app.click('#tb-import');
  assert.equal(await app.run('window.__asked'), 1, 'Bring in books asks to bring books in');
  await app.click('#theme-button');
  await app.until("document.querySelector('#theme-pop:popover-open')", 'the theme pop-up');
});

e2e('the shortcuts the toolbar shows are the ones that work: Ctrl+N adds a book and Ctrl+, opens Preferences', async (app) => {
  await app.key('n', { ctrl: true });
  await app.until("document.querySelector('dialog #f-title')", 'the New Book form');
  await app.run("document.querySelector('dialog').close()");
  await app.key(',', { ctrl: true });
  await app.until("document.querySelector('dialog#preferences')", 'Preferences');
});

e2e('the theme button opens a pop-up with the theme, the look and colour-safe colours, which change at once, and Escape closes it and puts the focus back', async (app) => {
  // From the keyboard: the button is reached, and Enter opens the pop-up.
  await app.run("document.getElementById('theme-button').focus()");
  await app.key('Enter');
  await app.until("document.querySelector('#theme-pop:popover-open')", 'the pop-up');
  assert.equal(await app.run("document.activeElement.dataset.value"), 'auto', 'the focus is on the choice in use, light, dark or auto first');
  assert.equal(await app.run(CHOSEN('tb-picker', 'Colours')), 'recon');
  const listed = require('../src/renderer/shared/theme/themes.json');
  const offered = (group) => app.run(`[...document.querySelectorAll('${GROUP('tb-picker', group)} [role=radio]')].map((b) => b.dataset.value)`);
  assert.deepEqual(await offered('Light, dark or auto'), ['light', 'dark', 'auto']);
  assert.deepEqual((await offered('Colours')).sort(), listed.families.map((f) => f.id).sort(), 'every colour in the list');
  assert.deepEqual((await app.run(`[...document.querySelectorAll('${GROUP('tb-picker', 'Look')} [role=radio]')].map((b) => b.dataset.value)`)).sort(), require('../src/renderer/shared/theme/looks.json').looks.map((l) => l.id).sort(), 'every look in the list');
  // The typefaces: this app's own come first and keep their names, the suite's follow, and the suite's Inter is not offered twice.
  const fonts = await app.run(`[...document.querySelectorAll('${GROUP('tb-picker', 'Typeface')} [role=radio]')].map((b) => b.dataset.value)`);
  assert.ok(['inter', 'system', 'atkinson'].every((id) => fonts.includes(id)) && fonts.includes('lexend') && fonts.includes('opendyslexic'), 'own and suite typefaces');
  assert.equal(fonts.filter((id) => id === 'inter').length, 1, 'Inter once');
  assert.equal(await app.run(CHOSEN('tb-picker', 'Look')), 'solid');

  await app.click(OPTION('tb-picker', 'Colours', 'parchment'));
  await app.until("document.documentElement.dataset.theme === 'sepia'", 'the page to change');
  assert.equal((await app.run('window.desk.settings()')).theme, 'sepia', 'and it is kept');
  await app.click(OPTION('tb-picker', 'Look', 'metallic'));
  await app.until("document.documentElement.dataset.surface === 'metallic'", 'Metallic');
  await app.click(OPTION('tb-picker', 'Look', 'glass'));
  await app.until("document.documentElement.dataset.surface === 'glass'", 'Glass');
  assert.equal(await app.run(CHOSEN('tb-picker', 'Look')), 'glass');
  await app.click('#tb-safe');
  await app.until("document.documentElement.dataset.colors === 'safe'", 'colour-safe colours');
  // A typeface of the suite's: the page is set in it, and the choice is kept under the name the app saves fonts by.
  await app.click(OPTION('tb-picker', 'Typeface', 'lexend'));
  await app.until("document.documentElement.dataset.font === 'lexend'", 'the typeface');
  assert.equal((await app.run('window.desk.settings()')).uiFont, 'lexend');
  assert.match(await app.run("getComputedStyle(document.body).fontFamily"), /Lexend/);
  await app.click(OPTION('tb-picker', 'Typeface', 'inter'));
  await app.until("!document.documentElement.dataset.font", 'this app\'s own Inter again');

  // High Contrast stays solid, and says why.
  await app.click(OPTION('tb-picker', 'Colours', 'contrast'));
  await app.until("document.documentElement.dataset.theme === 'contrast-light'");
  assert.equal(await app.run("document.documentElement.dataset.surface"), 'solid');
  assert.match(await app.run("document.querySelector('#tb-look-note').textContent"), /High Contrast stays solid/);

  await app.key('Escape');
  await app.until("!document.querySelector('#theme-pop:popover-open')", 'Escape to close the pop-up');
  assert.equal(await app.run("document.activeElement.id"), 'theme-button', 'the focus is back on the button');

  // Preferences shows the same, and a change there reaches the pop-up the next time it opens.
  await app.run('void AD.openPreferences()');
  await app.until("document.querySelector('#pref-picker [role=radiogroup]')");
  assert.equal(await app.run(CHOSEN('pref-picker', 'Colours')), 'contrast');
  // The picker is the same one as in the pop-up, and nothing inside the window scrolls except the section itself.
  assert.equal(await app.run(`document.querySelectorAll('${GROUP('pref-picker', 'Colours')} [role=radio]').length`), require('../src/renderer/shared/theme/themes.json').families.length, 'every colour');
  assert.equal(await app.run("[...document.querySelectorAll('#preferences *')].filter((el) => !el.classList.contains('prefs-panes') && ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1).length"), 0, 'one scroll, not a box inside a box');
  assert.equal(await app.run(CHOSEN('pref-picker', 'Colours')), 'contrast', 'the one in use is marked');
  await app.click(OPTION('pref-picker', 'Colours', 'plum'));
  await app.until("document.documentElement.dataset.theme === 'plum-light'");
  assert.equal(await app.run(CHOSEN('pref-picker', 'Colours')), 'plum', 'and the mark moves');
  await app.run("document.querySelector('dialog#preferences').close()");
  await app.click('#theme-button');
  await app.until("document.querySelector('#theme-pop:popover-open')");
  assert.equal(await app.run(CHOSEN('tb-picker', 'Colours')), 'plum');
});

e2e('a font a person adds is kept by the main process as a plain file, checked there, and a name or file that is not a font is refused', async (app) => {
  const bytes = [...fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'shared', 'theme', 'fonts', 'jetbrains-mono', 'jetbrains-mono-latin-wght-normal.woff2'))];
  assert.deepEqual(await app.run('window.desk.fontsList()'), [], 'none to begin with');
  await app.run(`window.desk.fontsWrite({ id: 'My Test Font.woff2' }, new Uint8Array(${JSON.stringify(bytes)})).then(() => true)`);
  const listed = await app.run('window.desk.fontsList()');
  assert.deepEqual(listed.map((item) => [item.id, item.format]), [['My Test Font.woff2', 'woff2']]);
  assert.equal(await app.run("window.desk.fontsRead('My Test Font.woff2').then((b) => b.length)"), bytes.length, 'read back as it was written');
  assert.match(await app.run("window.desk.fontsRead('../settings.json').then(() => 'read it', (e) => e.message)"), /not the name of an added font/, 'only names the folder would have made itself');
  assert.notEqual(await app.run("window.desk.fontsWrite({ id: 'Fake.ttf' }, new Uint8Array([104, 105])).then(() => 'kept it', () => 'refused')"), 'kept it', 'a text file renamed .ttf is not a font');
  await app.run("window.desk.fontsRemove('My Test Font.woff2').then(() => true)");
  assert.deepEqual(await app.run('window.desk.fontsList()'), [], 'and it goes when removed');
});

e2e('the pop-up closes when you click away, and its link goes to Preferences', async (app) => {
  await app.click('#theme-button');
  await app.until("document.querySelector('#theme-pop:popover-open')");
  await app.click('#tb-more');
  await app.until("document.querySelector('dialog#preferences')", 'Preferences to open');
  assert.equal(await app.run("document.querySelector('#theme-pop:popover-open') === null"), true, 'the pop-up is gone');
  await app.run("document.querySelector('dialog#preferences').close()");
  await app.click('#theme-button');
  await app.until("document.querySelector('#theme-pop:popover-open')");
  await app.run("document.getElementById('view').click(); document.body.click()");
  await app.run("document.querySelector('#theme-pop').hidePopover()"); // a click outside does the same, and the browser does it for real
  assert.equal(await app.run("document.querySelector('#theme-pop:popover-open') === null"), true);
});

e2e('the sidebar starts below the bars and the toolbar, and keeps below them when a bar appears', async (app) => {
  const measure = () => app.run("({ top: document.getElementById('top').offsetHeight, variable: getComputedStyle(document.documentElement).getPropertyValue('--bars-h').trim(), side: document.querySelector('.side').getBoundingClientRect().top })");
  let now = await measure();
  assert.equal(now.variable, `${now.top}px`, 'the sidebar knows how tall the top is');
  assert.ok(now.top >= 40, 'the toolbar is there');
  assert.ok(now.side >= now.top - 1, 'and the sidebar starts below it');
  await app.run('AD.state.sample = true; AD.drawBars()');
  await app.until("getComputedStyle(document.documentElement).getPropertyValue('--bars-h').trim() === document.getElementById('top').offsetHeight + 'px' && document.getElementById('top').offsetHeight > 60", 'the made-up catalog bar to add its height');
  now = await measure();
  assert.ok(now.side >= now.top - 1, 'the sidebar is still below it');
});

// ---- Customize Theme ----

// A colour picker being dragged says "input" over and over, and "change" only when it is let go.
const drag = (app, selector, colour) => app.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.value = ${JSON.stringify(colour)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const variable = (app, name) => app.run(`getComputedStyle(document.documentElement).getPropertyValue('${name}').trim()`);
const panelColor = (app, name = '--page') => app.run(`getComputedStyle(document.querySelector('.toolbar')).getPropertyValue('${name}').trim()`);
const PANEL_IS = (colour) => `getComputedStyle(document.querySelector('.toolbar')).getPropertyValue('--page').trim() === '${colour}'`;
const colours = async (app) => ({ accent: await variable(app, '--accent'), panel: await panelColor(app), desk: await variable(app, '--desk') });
const change = (app, changes) => app.run(`window.desk.saveSettings(${JSON.stringify(changes)}).then((s) => { AD.applyLook(s); document.dispatchEvent(new CustomEvent('ad:look', { detail: s })); })`);

e2e('Customize Theme: a swatch or any colour changes the page, stays readable, is kept, and goes back', async (app) => {
  assert.equal(await app.run('window.desk.runCommand("customize-theme")'), true, 'it is a command in the View menu');
  await app.until("document.querySelector('dialog#customize[open]')", 'Customize Theme to open');
  const plain = await colours(app);

  // Every swatch and picker has a name, and nothing is chosen yet: "the theme's own" is the one pressed.
  const names = await app.run("[...document.querySelectorAll('#customize .swatch, #customize input[type=color]')].map((e) => e.getAttribute('aria-label'))");
  assert.equal(names.length, 3 * 8 + 3);
  assert.ok(names.every((n) => n && n.length > 5));
  assert.equal(await app.run("document.querySelectorAll('#customize .swatch[aria-pressed=\"true\"]').length"), 3, 'the theme\'s own, for each of the three');

  // An accent swatch: the page takes it (changed only as much as it takes to be read), and it is kept.
  await app.run("document.querySelector('#customize [aria-label=\"Accent colour #e8590c\"]').click()");
  await app.until(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() !== '${plain.accent}'`, 'the accent to change');
  const READS = "ADBrand.contrast(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), getComputedStyle(document.documentElement).getPropertyValue('--page').trim()) >= 4.5";
  assert.equal(await variable(app, '--accent-fill'), '#e8590c', 'a filled button is exactly the colour picked');
  assert.equal(await app.run("ADBrand.contrast(getComputedStyle(document.documentElement).getPropertyValue('--on-fill').trim(), '#e8590c') >= 4.5"), true, 'and its words can be read');
  assert.equal((await app.run('window.desk.settings()')).brand.accent, '#e8590c', 'kept');
  assert.equal(await app.run("document.querySelector('#customize [aria-label=\"Accent colour #e8590c\"]').getAttribute('aria-pressed')"), 'true');
  assert.equal(await app.run(READS), true, 'a link in it can be read on the page');

  // A panel swatch changes the sidebar and the toolbar, and its words follow.
  await app.run("document.querySelector('#customize [aria-label=\"Panel colour #12355b\"]').click()");
  await app.until(PANEL_IS('#12355b'), 'the panel to change');
  assert.equal(await app.run(`ADBrand.contrast(${JSON.stringify(await panelColor(app, '--text'))}, '#12355b') >= 4.5`), true);
  assert.equal(await app.run("getComputedStyle(document.querySelector('.side')).color === getComputedStyle(document.querySelector('.toolbar')).color"), true, 'the sidebar and the toolbar agree');

  // Any colour, from the picker: it shows while it is dragged, and is kept when it is let go.
  await drag(app, '#custom-background', '#2d1a47');
  assert.equal(await variable(app, '--desk'), '#2d1a47', 'shown as it is dragged');
  assert.equal((await app.run('window.desk.settings()')).brand.background, '', 'not kept yet');
  await app.run("document.querySelector('#custom-background').dispatchEvent(new Event('change', { bubbles: true }))");
  for (let i = 0; i < 30 && (await app.run('window.desk.settings()')).brand.background !== '#2d1a47'; i += 1) await new Promise((r) => setTimeout(r, 100));
  assert.equal((await app.run('window.desk.settings()')).brand.background, '#2d1a47', 'kept when let go');

  // A colour that would not be readable is changed so that it is: pale yellow on a white page.
  await drag(app, '#custom-accent', '#ffff00');
  await app.run("document.querySelector('#custom-accent').dispatchEvent(new Event('change', { bubbles: true }))");
  for (let i = 0; i < 30 && (await app.run('window.desk.settings()')).brand.accent !== '#ffff00'; i += 1) await new Promise((r) => setTimeout(r, 100));
  assert.notEqual(await variable(app, '--accent'), '#ffff00');
  assert.equal(await app.run(READS), true);

  // Glass stays solid while a panel or background colour is in use, and the dialog says so.
  await change(app, { surface: 'glass' });
  await app.until("document.documentElement.dataset.surface === 'solid' && /Glass stays solid/.test(document.querySelector('#customize .note').textContent)", 'the note about Glass');

  // High Contrast keeps its own colours, and says so.
  await change(app, { theme: 'contrast' });
  await app.until("/High Contrast, which keeps its own colours/.test(document.querySelector('#customize .note').textContent)", 'the note about High Contrast');
  const highContrast = require('../src/renderer/shared/theme/themes.json').themes.find((t) => t.id === 'contrast');
  assert.equal(await variable(app, '--accent'), highContrast.swatch.accent, 'High Contrast\'s own yellow');
  assert.equal(await panelColor(app), '#000000');
  assert.equal(await app.run('document.adoptedStyleSheets.reduce((n, sheet) => n + sheet.cssRules.length, 0)'), 0, 'none of your colours are on it');
  await change(app, { theme: 'light', themeMode: 'auto', surface: 'solid' });

  // Back to the theme's own: all three at once.
  await app.click('#customize-reset');
  await app.until(PANEL_IS(plain.panel), 'the panel to go back');
  assert.deepEqual(await colours(app), plain);
  assert.deepEqual((await app.run('window.desk.settings()')).brand, { accent: '', panel: '', background: '' });
  assert.equal(await app.run("document.querySelectorAll('#customize .swatch[aria-pressed=\"true\"]').length"), 3);
  await app.key('Escape');
  await app.until("!document.querySelector('dialog#customize')", 'Escape to close it');
});

e2e('a colour that was only being tried does not stay when the dialog is closed, and Customize Theme opens from the pop-up and from Preferences', async (app) => {
  await app.click('#theme-button');
  await app.until("document.querySelector('#theme-pop:popover-open')");
  await app.click('#tb-customize');
  await app.until("document.querySelector('dialog#customize[open]')", 'Customize Theme from the pop-up');
  const plain = await variable(app, '--desk');
  await drag(app, '#custom-background', '#4d1518');
  assert.equal(await variable(app, '--desk'), '#4d1518');
  await app.key('Escape'); // without letting the colour go
  await app.until("!document.querySelector('dialog#customize')");
  await app.until(`getComputedStyle(document.documentElement).getPropertyValue('--desk').trim() === '${plain}'`, 'the tried colour to go');
  assert.equal((await app.run('window.desk.settings()')).brand.background, '');

  await app.run('void AD.openPreferences()');
  await app.until("document.querySelector('#pref-customize')");
  await app.click('#pref-customize');
  await app.until("document.querySelector('dialog#customize[open]') && !document.querySelector('dialog#preferences')", 'Customize Theme from Preferences');
});

e2e('Back to the usual in Preferences takes your colours off too', async (app) => {
  await app.run("window.desk.saveSettings({ brand: { accent: '#e8590c', panel: '#14432f' }, theme: 'sepia' }).then((s) => { AD.applyLook(s); })");
  await app.until(PANEL_IS('#14432f'));
  await app.run('void AD.openPreferences()');
  await app.until("document.querySelector('#pref-picker [role=radiogroup]')");
  await app.clickText('Back to the usual', 'dialog');
  await app.until(`document.documentElement.dataset.theme !== 'sepia' && !(${PANEL_IS('#14432f')})`, 'the usual look to come back');
  assert.deepEqual((await app.run('window.desk.settings()')).brand, { accent: '', panel: '', background: '' });
});

// ---- Accounts ----

e2e('an account is added and changed in its form, shows on the Desk when it renews, and comes back from the Trash', async (app) => {
  await app.goTo('#/accounts');
  await app.until("document.querySelector('main .card.empty')", 'the empty screen');
  await app.clickText('Add an account', 'main');
  await app.until("document.querySelector('dialog #f-name')", 'the form');
  await app.fill('#f-name', 'Made-up Host');
  await app.fill('#f-kind', 'business');
  await app.fill('#f-amount', '12.50');
  await app.fill('#f-period', 'month');
  const soon = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await app.fill('#f-renews_on', soon);
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]') && document.querySelector('#yearly')", 'the yearly cost');
  let [account] = (await app.call('accounts')).accounts;
  assert.deepEqual([account.cost, account.currency, account.status], ['1250', 'USD', 'in-use']);

  // Saving the form again without touching it changes nothing, and a new amount keeps its currency.
  await app.clickText('Edit', 'main');
  await app.until("document.querySelector('dialog #f-amount')");
  assert.equal(await app.run("document.querySelector('#f-amount').value"), '12.50');
  await app.fill('#f-amount', '15');
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]')");
  [account] = (await app.call('accounts')).accounts;
  assert.deepEqual([account.cost, account.currency, account.period], ['1500', 'USD', 'month']);

  await app.goTo('#/');
  await app.until("document.querySelector('#renewals')", 'the renewal on the Desk, with no books yet');

  await app.goTo('#/accounts');
  await app.until("document.querySelector('main .list')");
  await app.clickText('Renewed', 'main');
  await app.until("document.querySelector('dialog #f-renews_on')", 'the next date');
  const next = await app.run("document.querySelector('#f-renews_on').value");
  assert.ok(next > soon, 'a later date is suggested');
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]')");
  assert.equal((await app.call('accounts')).accounts[0].renews_on, next);

  await app.clickText('Remove', 'main');
  await app.until("document.querySelector('dialog button.danger')");
  await app.clickText('Remove', 'dialog');
  await app.until("document.querySelector('main .card.empty')", 'the list to be empty again');
  const [binned] = await app.call('trash');
  assert.equal(binned.kind, 'account');
  await app.call('restoreTrash', { id: binned.id });
  assert.equal((await app.call('accounts')).accounts.length, 1);

  // A cost added to an account that had none takes the currency the form shows.
  await app.call('saveAccount', { name: 'No cost yet' });
  await app.goTo('#/');
  await app.goTo('#/accounts');
  await app.until(`document.querySelector('[aria-label="Edit No cost yet"]')`);
  await app.click('[aria-label="Edit No cost yet"]');
  await app.until("document.querySelector('dialog #f-amount')");
  await app.fill('#f-amount', '30');
  await app.fill('#f-period', 'year');
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]')");
  const added = (await app.call('accounts')).accounts.find((a) => a.name === 'No cost yet');
  assert.deepEqual([added.cost, added.currency], ['3000', 'USD']);
});

// ---- The business checklist ----

e2e('the starter list is added, a job waits for another until it is done, and a job added by hand keeps its ticks', async (app) => {
  await app.goTo('#/checklist');
  await app.until("document.querySelector('main .card.empty')", 'the empty screen');
  await app.clickText('Add the starter list', 'main');
  await app.until("document.querySelector('#progress')", 'the list');
  const jobs = async () => (await app.call('checklist')).jobs;
  const stores = async () => (await jobs()).find((job) => job.title === 'Open your store accounts');
  assert.equal((await stores()).waiting_for.length, 2);
  await app.click('[aria-label="Set up an email address for the business: done"]');
  await app.until(`document.querySelector('[aria-label="Set up an email address for the business: not done after all"]')`, 'it to be done');
  assert.deepEqual((await stores()).waiting_for, ['Open a bank account kept only for the business']);

  await app.clickText('Add a job', 'main');
  await app.until("document.querySelector('dialog #f-title')", 'the form');
  await app.fill('#f-title', 'Order business cards');
  await app.fill('#f-amount', '20');
  await app.run("[...document.querySelectorAll('dialog fieldset label')].find((l) => l.textContent === 'Get a web address').click()");
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]')");
  let card = (await jobs()).find((job) => job.title === 'Order business cards');
  assert.deepEqual([card.cost, card.currency, card.waiting_for], ['2000', 'USD', ['Get a web address']]);

  // Saving the form again without touching it changes nothing, and clearing the tick ends the wait.
  await app.until(`document.querySelector('[aria-label="Edit Order business cards"]')`, 'the job on the screen');
  await app.click('[aria-label="Edit Order business cards"]');
  await app.until("document.querySelector('dialog #f-title')");
  assert.equal(await app.run("document.querySelectorAll('dialog fieldset input:checked').length"), 1);
  await app.run("document.querySelector('dialog fieldset input:checked').click()");
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]')");
  card = (await jobs()).find((job) => job.title === 'Order business cards');
  assert.deepEqual([card.waits_on, card.cost], [[], '2000']);

  await app.until(`document.querySelector('[aria-label="Remove Order business cards"]')`, 'the job on the screen');
  await app.click('[aria-label="Remove Order business cards"]');
  await app.until("document.querySelector('dialog[open]')");
  await app.clickText('Remove', 'dialog');
  await app.until(`!document.querySelector('[aria-label="Edit Order business cards"]')`, 'it to go');
  assert.equal((await app.call('trash'))[0].kind, 'job');
});

// ---- Costs and profit ----

e2e('a cost and money received are typed in, show against their book, and a removed one waits in the Trash', async (app) => {
  await app.call('saveBook', { title: 'Made-up Ledger' });
  await app.goTo('#/profit');
  await app.until("document.querySelector('main .card.empty')", 'the empty screen');
  await app.clickText('Add a cost', 'main');
  await app.until("document.querySelector('dialog #f-amount')", 'the form');
  await app.fill('#f-amount', '80');
  const book = await app.run("[...document.querySelector('#f-for').options].find((o) => o.textContent === 'Made-up Ledger').value");
  await app.fill('#f-for', book);
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]') && document.querySelector('#by-book')", 'the book table');
  let data = await app.call('profit', {});
  assert.deepEqual([data.costs[0].amount, data.costs[0].currency, data.costs[0].for_label], ['8000', 'USD', 'Made-up Ledger']);

  await app.clickText('Add money received', 'main');
  await app.until("document.querySelector('dialog #f-amount')", 'the form');
  await app.fill('#f-amount', '100');
  await app.fill('#f-for', book);
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]')");
  await app.until("document.querySelector('#by-book') && document.querySelector('#by-book').closest('section').textContent.includes('$20.00')", 'the profit');

  // Saving an entry again without touching it changes nothing.
  await app.until(`document.querySelector('[aria-label="Edit $80.00"]')`, 'the entry');
  await app.click('[aria-label="Edit $80.00"]');
  await app.until("document.querySelector('dialog #f-amount')");
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]')");
  data = await app.call('profit', {});
  assert.equal(data.costs.find((c) => c.kind === 'cost').for_label, 'Made-up Ledger');

  await app.until(`document.querySelector('[aria-label="Remove $80.00"]')`, 'the entry');
  await app.click('[aria-label="Remove $80.00"]');
  await app.until("document.querySelector('dialog[open]')");
  await app.clickText('Remove', 'dialog');
  await app.until(`!document.querySelector('[aria-label="Remove $80.00"]')`, 'it to go');
  assert.equal((await app.call('trash'))[0].kind, 'cost');
});

// ---- Direct sales ----

e2e('copies are added and sold in their forms, the stock and the profit both change, and an entry can be removed', async (app) => {
  const book = (await app.call('saveBook', { title: 'Made-up Pocket Book' })).id;
  await app.call('saveEdition', { book_id: book, format: 'paperback' });
  await app.goTo('#/selling');
  await app.until("document.querySelector('main .card.empty')", 'the empty screen');
  const choose = (field) => app.run(`document.querySelector('${field}').options[1].value`);
  await app.clickText('Add copies', 'main');
  await app.until("document.querySelector('dialog #f-units')", 'the form');
  await app.fill('#f-edition_id', await choose('#f-edition_id'));
  await app.fill('#f-units', '20');
  await app.fill('#f-amount', '100');
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]') && document.querySelector('#stock')", 'the stock');
  await app.clickText('Add a sale', 'main');
  await app.until("document.querySelector('dialog #f-units')", 'the form');
  await app.fill('#f-edition_id', await choose('#f-edition_id'));
  await app.fill('#f-units', '4');
  await app.fill('#f-amount', '52');
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]') && document.querySelector('#sales')", 'the sale');
  const view = await app.call('selling');
  assert.deepEqual([view.stock[0].on_hand, view.sales[0].currency], [16, 'USD']);
  const { profit } = await app.call('profit', {});
  assert.equal(profit.totals[0].profit_minor, '-4800');

  await app.until(`document.querySelector('[aria-label="Remove bought 20"]')`, 'the entry');
  await app.click('[aria-label="Remove bought 20"]');
  await app.until("document.querySelector('dialog[open]')");
  await app.clickText('Remove', 'dialog');
  await app.until(`!document.querySelector('[aria-label="Remove bought 20"]')`, 'it to go');
  assert.equal((await app.call('trash'))[0].kind, 'copies');
});

const salesFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ad-sales-')), 'table-sales.csv');
fs.writeFileSync(salesFile, ['Date,Product,Quantity,Total,Payment Method,Order ID',
  '03/04/2026,Made-up Pocket Book (Paperback),2,24.00,Visa,T1', '03/05/2026,Fair special,1,9.00,Cash,T2'].join('\n'));
e2e('a file of sales is brought in: the date order is asked, an unknown product is given its edition, and it can be undone', async (app) => {
  const book = (await app.call('saveBook', { title: 'Made-up Pocket Book' })).id;
  await app.call('saveEdition', { book_id: book, format: 'paperback' });
  await app.goTo('#/selling');
  await app.until("document.querySelector('main .card.empty')", 'the empty screen');
  await app.clickText('Bring in sales from a file…', 'main');
  await app.until("document.querySelector('dialog.import-dialog #col-date')", 'the column matching step');
  await app.clickText('Check what it found', 'dialog');
  await app.until("document.querySelector('dialog #opt-date')", 'the question about the date');
  assert.equal(await app.run("document.querySelector('dialog button.primary').disabled"), true, 'nothing is brought in until it is answered');
  await app.fill('dialog #opt-date', 'month-first');
  await app.until("!document.querySelector('dialog button.primary').disabled", 'the answer');
  await app.run("(() => { const s = document.querySelector('dialog tr.attention select'); s.value = s.options[1].value; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await app.until("[...document.querySelectorAll('dialog button')].some((b) => b.textContent === 'Bring in 2 sales')", 'both sales');
  await app.clickText('Bring in 2 sales', 'dialog');
  await app.until("!document.querySelector('dialog') && document.querySelector('main section[aria-labelledby=sales-imports-h]')", 'the list of imports');
  const view = await app.call('selling');
  assert.deepEqual(view.sales.map((x) => [x.sold_on, x.units, x.amount_typed, x.paid_by]), [['2026-03-05', 1, '9.00', 'cash'], ['2026-03-04', 2, '24.00', 'card']]);
  await app.clickText('Undo', 'main section[aria-labelledby=sales-imports-h]');
  await app.until("document.querySelector('dialog')", 'the question');
  await app.clickText('Undo the import', 'dialog');
  await app.until("document.querySelector('main .card.empty')", 'the empty screen again');
  assert.equal((await app.call('selling')).sales.length, 0);
}, { env: { RTAD_TEST_FILES: JSON.stringify({ sales: salesFile }) } });

const summaryFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-year-'));
e2e('a year is saved as a spreadsheet file, and a second time beside the first', async (app) => {
  await app.call('saveCost', { amount: '5', currency: 'USD', spent_on: '2026-03-04' });
  await app.goTo('#/profit');
  await app.until("document.querySelector('#profit-year')", 'the year');
  await app.fill('#profit-year', '2026');
  await app.until("[...document.querySelectorAll('main button')].some((b) => b.textContent.startsWith('Save the 2026'))", 'the button');
  const answers = await app.run("window.desk.saveYearEnd('2026').then((a) => window.desk.saveYearEnd('2026').then((b) => [a.value, b.value]))");
  assert.deepEqual(answers, ['RT Author Desk 2026.csv', 'RT Author Desk 2026 (2).csv']);
  assert.match(fs.readFileSync(path.join(summaryFolder, answers[0]), 'utf8'), /Out,Something else,USD/);
}, { env: { RTAD_TEST_FILES: JSON.stringify({ exportFolder: summaryFolder }) } });

// ---- Launch ----

e2e('a launch is planned in its form, a task is ticked, and a store field is copied', async (app) => {
  const book = (await app.call('saveBook', { title: 'Made-up Launch' })).id;
  await app.goTo('#/launch');
  await app.until("document.querySelector('main .card.empty')", 'the empty screen');
  await app.clickText('Plan a launch', 'main');
  await app.until("document.querySelector('dialog #f-release_on')", 'the form');
  await app.fill('#f-book_id', book);
  await app.fill('#f-release_on', '2027-05-01');
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]') && document.querySelector('main input[type=checkbox]')", 'the plan');
  await app.click('main input[type=checkbox]');
  await app.until("document.querySelector('main input[type=checkbox]').checked && [...document.querySelectorAll('main p.note')].some((p) => p.textContent.includes('Done '))", 'the tick');
  assert.equal((await app.call('launches')).launches[0].left, 9);

  await app.call('saveListingText', { book_id: book, description: 'A made-up story.' });
  await app.goTo(`#/kit/${book}`);
  await app.until("document.querySelector('main details')", 'the stores');
  assert.equal((await app.run("window.desk.copyText('A made-up story.')")).ok, true);
});

// ---- Promotion ----

const reportFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'rtad-ad-report-'));
fs.writeFileSync(path.join(reportFolder, 'made-up-ads.csv'), 'Date,Campaign Name,Spend,Clicks\n2027-05-02,Made-up Push,4.50,12\n2027-05-03,Made-up Push,5.50,9\n2027-08-01,Made-up Push,1.00,1\nTotal,,11.00,22\n');

e2e('an ad report is checked and brought into a campaign, and a count is typed', async (app) => {
  await app.call('saveCampaign', { name: 'Made-up Push', starts_on: '2027-05-01', ends_on: '2027-05-31', amount: '8', currency: 'USD' });
  await app.goTo('#/promotion');
  await app.until("document.querySelector('main section.card h2')", 'the campaign');
  await app.clickText('Bring in an ad report', 'main');
  await app.until("document.querySelector('dialog #in-spend')", 'the columns');
  await app.clickText('Check', 'dialog');
  await app.until("(document.querySelector('dialog [role=status]')?.textContent || '').includes('2 rows to bring in')", 'the check');
  await app.clickText('Bring them in', 'dialog');
  await app.until("!document.querySelector('dialog[open]') && document.querySelector('main dl.facts')?.textContent.includes('10.00')", 'the spending');
  const campaign = (await app.call('promotion')).campaigns[0];
  assert.ok(campaign.over_budget.includes('2.00'));
  assert.equal(campaign.clicks, 21);

  await app.clickText('Add a count', 'main');
  await app.until("document.querySelector('dialog #f-total')", 'the form');
  await app.fill('#f-measure', 'Mailing list');
  await app.fill('#f-total', '250');
  await app.clickText('Save', 'dialog');
  await app.until("!document.querySelector('dialog[open]') && document.querySelector('main section[aria-labelledby=audience] h3')", 'the count');
  assert.equal((await app.call('promotion')).audience[0].latest.total, 250);
}, { env: { RTAD_TEST_FILES: JSON.stringify({ table: path.join(reportFolder, 'made-up-ads.csv') }) } });

// ---- Find and arrange ----

e2e('a view is saved, a list is sorted and a column hidden, a row has a menu, and Go to finds an ISBN', async (app) => {
  const beta = (await app.call('saveBook', { title: 'Beta Made-up', business_status: 'live' })).id;
  await app.call('saveBook', { title: 'Alpha Made-up', business_status: 'planned' });
  const edition = (await app.call('saveEdition', { book_id: beta, format: 'paperback' })).id;
  await app.call('addIsbn', { number: '9780306406157', editionId: edition });
  const titles = "[...document.querySelectorAll('main tbody tr td:first-child a')].map((a) => a.textContent).join()";

  await app.goTo('#/books');
  await app.until("document.querySelector('main th button.sort')", 'the arranged list');
  await app.clickText('Title', 'main thead');
  await app.until(`${titles} === 'Alpha Made-up,Beta Made-up'`, 'sorted up');
  await app.clickText('Title', 'main thead');
  await app.until(`${titles} === 'Beta Made-up,Alpha Made-up'`, 'sorted down');
  await app.clickText('Columns', 'main');
  await app.until("document.querySelector('dialog input[type=checkbox]')", 'the columns box');
  await app.run("[...document.querySelectorAll('dialog label.check')].find((l) => l.textContent.trim() === 'Pen name').querySelector('input').click()");
  await app.clickText('Done', 'dialog');
  await app.until("[...document.querySelectorAll('main th')].some((th) => th.hidden && th.textContent === 'Pen name')", 'the hidden column');

  await app.run("document.querySelector('main tbody a').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))");
  await app.until("[...document.querySelectorAll('.context-menu button')].some((b) => b.textContent === 'Listing kit')", 'the menu');
  await app.run("document.querySelector('.context-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await app.until("!document.querySelector('.context-menu')", 'the menu gone');

  await app.call('saveView', { name: 'Live ones', filter: { status: 'live' } });
  await app.goTo('#/');
  await app.until("[...document.querySelectorAll('main a')].some((a) => a.textContent === 'Live ones')", 'the view on the Desk');
  await app.clickText('Live ones', 'main');
  await app.until(`${titles} === 'Beta Made-up'`, 'the view');

  await app.run('AD.openPalette()');
  await app.until("document.querySelector('#palette-input')", 'Go to');
  await app.fill('#palette-input', '978030640');
  await app.until("[...document.querySelectorAll('.palette li.palette-group')].some((li) => li.textContent === 'ISBNs')", 'the ISBN');
});

// The narrowest a window can sensibly be, and the text doubled: nothing may push the page sideways.
e2e('every screen fits a small window at double size', async (app) => {
  await app.call('saveBook', { title: 'A made-up book with a rather long title that has to wrap somewhere' });
  await app.run("document.body.style.zoom = '2'");
  const wide = [];
  for (const screen of require('../src/shared/screens').SCREENS) {
    await app.goTo(`#/${screen.hash}`);
    await app.until("document.querySelector('main h1')", screen.label);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const over = await app.run('document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth');
    if (over > 1) wide.push(`${screen.label} by ${over}px`);
  }
  assert.deepEqual(wide, []);
});

// ---- Word from RT Press ----

e2e('a finished book sent by RT Press waits on the Desk and is added when accepted', async (app) => {
  const { MadeList } = require('../src/main/made-list');
  new MadeList(app.userData).add({ book_id: 'story-1', title: 'The Made-up Tide', author: '', format: 'paperback', pages: 312, trim: '6x9', printer: 'kdp', isbn: '', date: '2027-03-14' });
  await app.goTo('#/books');
  await app.goTo('#/');
  await app.until("document.querySelector('#finished')", 'the card');
  await app.clickText('Accept…', 'main');
  await app.until("document.querySelector('dialog select')", 'the form');
  await app.clickText('Accept', 'dialog');
  await app.until("!document.querySelector('#finished')", 'the card gone');
  assert.deepEqual((await app.call('books')).map((b) => b.title), ['The Made-up Tide']);
});

// ---- Looks ----

e2e('every look reaches the whole window on each screen, by the suite\'s own check', async (app) => {
  await app.call('saveBook', { title: 'Made-up Looks' });
  await app.call('addStarterJobs');
  await app.call('saveCost', { amount: '5', currency: 'USD' });
  for (const hash of ['#/', '#/books', '#/money', '#/royalties', '#/selling', '#/launch', '#/promotion', '#/profit', '#/calculator', '#/calendar', '#/clashes', '#/isbns', '#/names', '#/accounts', '#/checklist', '#/trash']) {
    await app.goTo(hash);
    await app.until("document.querySelector('main h1')", hash);
    assert.deepEqual(await app.run("import('./shared/theme/look-check.js').then((m) => m.checkLooks())"), [], hash);
  }
});

// ---- Settings from 1.2.1 ----

test('settings from 1.2.1 open as they looked, and a choice made afterwards is not moved back on the next start', { skip: !enabled && 'run npm run test:e2e (or set RTAD_E2E=1) to try the real app', timeout: 120_000 }, async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-old-'));
  const saved = () => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8'));
  const old = (theme, glass) => fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ theme, glass, colorSafe: false, uiFont: 'inter', textSize: 15, welcomed: true }));
  const open = async (what) => {
    const app = await launch({ userData });
    try {
      await what(app);
      assert.deepEqual(app.problems, [], 'the page reported no errors');
    } finally {
      await app.close();
    }
  };
  const look = (app) => app.run('({ theme: document.documentElement.dataset.theme, surface: document.documentElement.dataset.surface })');
  try {
    // Aero was see-through with Glass off. It keeps that look by getting Glass, which can then be turned off, and stays off.
    old('aero', false);
    await open(async (app) => {
      assert.deepEqual(await look(app), { theme: 'mist', surface: 'glass' });
      await app.run("AD.setLook({ surface: 'solid' }).then(() => true)");
    });
    await open(async (app) => assert.deepEqual(await look(app), { theme: 'mist', surface: 'solid' }));

    // This app's Evergreen is now the dark Forest. It is saved under that name at once.
    old('evergreen', true);
    await open(async (app) => {
      assert.deepEqual(await look(app), { theme: 'forest', surface: 'glass' });
      assert.equal(saved().theme, 'forest', 'saved at once');
    });
    await open(async (app) => assert.equal((await look(app)).theme, 'forest'));

    old('blueOrange', false);
    await open(async (app) => assert.deepEqual(await look(app), { theme: 'blue-orange', surface: 'solid' }));
  } finally {
    try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* left for the system's own cleanup */ }
  }
});

// ---- Accessibility: what a program can check, on the real page ----

const { audit } = require('./e2e/audit.cjs');
const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));

e2e('the audit itself finds what it should: no name, no label, no alt, a repeated id, a tab order of its own, a hidden thing that can be reached, and controls too small and too close', async (app) => {
  assert.deepEqual(await audit(app), [], 'a plain screen is clean');
  await app.run(`(() => {
    const box = document.createElement('div');
    box.id = 'broken';
    box.innerHTML = '<button id="b1"><svg viewBox="0 0 1 1"></svg></button><input id="i1" type="text"><a href="#/" id="a1"></a><img id="m1" src="icon.svg">'
      + '<button id="dupe">one</button><button id="dupe">two</button><button tabindex="3" id="t3">x</button><div aria-hidden="true"><button id="hid">hidden</button></div>'
      + '<button id="tiny1">a</button><button id="tiny2">b</button><nav id="n1"></nav><div role="group" id="g1"><button>ok</button></div>';
    document.getElementById('view').append(box);
    for (const id of ['tiny1', 'tiny2']) { const el = document.getElementById(id); el.style.width = '10px'; el.style.height = '10px'; el.style.padding = '0'; }
  })()`);
  const found = (await audit(app)).join('\n');
  for (const expected of [
    /has no name for a screen reader: <button#b1>/, /has no name for a screen reader: <input#i1>/, /has no name for a screen reader: <a#a1>/,
    /is a picture with no alt: <img#m1>/, /the id "dupe" is used 2 times/, /has a tab order of its own \(tabindex above 0\): <button#t3>/,
    /is hidden from a screen reader but can be reached: <button#hid>/, /is too small to press and has another control too close \(10 by 10.*<button#tiny1>/,
    /is a group with no name: <div#g1>/,
  ]) assert.match(found, expected);
  assert.ok(!/<button#dupe>.*no name/.test(found), 'a button with words has a name');
  await app.run("document.getElementById('broken').remove()");
  assert.deepEqual(await audit(app), [], 'and it is clean again once the broken part is gone');
  // A list of tabs done badly: no name, two chosen, an unchosen tab in the tab order, a panel that doesn't point back, a tab with no panel, a hidden panel for the chosen tab.
  await app.run(`(() => {
    const box = document.createElement('div');
    box.id = 'badtabs';
    box.innerHTML = '<div role="tablist" id="tl"><button role="tab" id="ta" aria-selected="true" aria-controls="pa">A</button><button role="tab" id="tb" aria-selected="true" aria-controls="pb" tabindex="0">B</button>'
      + '<button role="tab" id="tc" aria-selected="false" tabindex="0" aria-controls="nowhere">C</button></div>'
      + '<section role="tabpanel" id="pa" aria-labelledby="ta" hidden>a</section><section role="tabpanel" id="pb" aria-labelledby="other">b</section>';
    document.getElementById('view').append(box);
  })()`);
  const tabs = (await audit(app)).join('\n');
  for (const expected of [/is a list of tabs with no name: <div#tl/, /has 2 tabs chosen, and should have one/, /is a tab that is not chosen but is in the tab order: <button#tc>/,
    /is a tab with no panel to show: <button#tc>/, /is a tab whose panel does not point back at it: <button#tb>/, /is a tab whose panel is hidden while it is chosen: <button#ta>/]) assert.match(tabs, expected);
  await app.run("document.getElementById('badtabs').remove()");
  assert.deepEqual(await audit(app), [], 'and clean again');
});

e2e('every screen and every window passes the checks: names, labels, headings, ids, and controls big enough to press', async (app) => {
  const failures = {};
  const check = async (what) => { const problems = await audit(app); if (problems.length) failures[what] = [...new Set(problems)]; };
  const closeAll = () => app.run("document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelectorAll('[popover]:popover-open').forEach((p) => p.hidePopover())");
  const clickIn = (scope, startsWith) => app.run(`[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find((b) => b.textContent.trim().startsWith(${JSON.stringify(startsWith)})).click()`);

  await app.run('window.desk.startSample().then(() => { AD.state.sample = true; AD.drawBars(); AD.refresh(); })');
  await settle(900);
  for (const hash of ['#/', '#/books', '#/audiobooks', '#/money', '#/royalties', '#/calculator', '#/calendar', '#/clashes', '#/isbns', '#/names', '#/accounts', '#/checklist', '#/profit', '#/selling', '#/launch', '#/promotion', '#/trash']) {
    await app.goTo(hash);
    await settle();
    await check(`the screen ${hash}`);
  }
  const book = (await app.call('books')).find((b) => b.title === 'Tidewater');
  await app.goTo(`#/book/${book.id}`);
  await settle(400);
  await check('a book\'s page');

  await app.click('#theme-button'); await settle(); await check('the theme pop-up'); await closeAll();
  for (const section of ['appearance', 'backups', 'updates', 'claude', 'applink']) {
    await app.run(`void AD.openPreferences(${JSON.stringify(section)})`); await settle(400); await check(`Preferences, ${section}`); await closeAll();
  }
  await app.run('void AD.openHelp()'); await settle(400); await check('the Help Center'); await app.run("document.querySelector('.help-nav button:nth-child(3)').click()"); await settle(200); await check('a Help guide'); await closeAll();
  await app.run('window.desk.runCommand("about")'); await settle(400); await check('About'); await closeAll();
  await app.run('window.desk.runCommand("customize-theme")'); await settle(400); await check('Customize Theme'); await closeAll();
  await app.key('k', { ctrl: true }); await settle(400); await check('Go to'); await app.fill('#palette-input', '>theme'); await settle(200); await check('Go to, with commands'); await closeAll();
  await app.run('void AD.addBook()'); await settle(400); await check('the New Book form'); await closeAll();
  await app.goTo(`#/book/${book.id}`); await settle(400);
  await clickIn('main', 'Add an edition'); await settle(400); await check('the edition form'); await closeAll();
  await clickIn('main', 'Credit someone'); await settle(400); await check('the credit form'); await closeAll();
  await clickIn('main', 'Add an ISBN'); await settle(400); await check('the ISBN form'); await closeAll();
  await clickIn('main', 'Edit'); await settle(400); await check('the Edit book form'); await closeAll();
  const kobo = "[...document.querySelectorAll('.cellbtn')].find((b) => /ebook on Kobo/i.test(b.getAttribute('aria-label')))?.click()";
  await app.run(kobo); await settle(400); await check('a store\'s square');
  await clickIn('dialog', 'Set a price'); await settle(300); await check('the price window, over the square'); await closeAll();
  await app.run(kobo); await settle(400); await clickIn('dialog', 'Change what it shows'); await settle(300); await check('the credits a store shows, over the square'); await closeAll();
  await app.goTo('#/clashes'); await settle(300); await clickIn('main', 'Dismiss'); await settle(300); await check('dismissing a clash'); await closeAll();
  await app.goTo('#/accounts'); await settle(300); await clickIn('main', 'Edit'); await settle(300); await check('the account form'); await closeAll();
  await app.goTo('#/names'); await settle(300);
  await clickIn('main', 'Add a store'); await settle(300); await check('adding a store'); await closeAll();
  await clickIn('main', 'Add a person'); await settle(300); await check('adding a person'); await closeAll();
  await app.goTo('#/'); await settle(300);
  await app.run('AD.startTour()'); await settle(600); await check('the tour');
  assert.deepEqual(failures, {}, 'every screen and window is clean');
});

e2e('the welcome is clean too', async (app) => {
  await app.until("document.querySelector('dialog[open]')", 'the welcome');
  assert.deepEqual(await audit(app), []);
}, { welcome: true });

e2e('a window over the page has its own name when another is under it', async (app) => {
  const book = await app.call('saveBook', { title: 'Tidewater' });
  const edition = await app.call('saveEdition', { book_id: book.id, format: 'ebook' });
  await app.call('saveListing', { edition_id: edition.id, store_id: 'store-kobo', status: 'live' });
  await app.goTo(`#/book/${book.id}`);
  await app.until("document.querySelector('.cellbtn')");
  await app.run("[...document.querySelectorAll('.cellbtn')].find((b) => /Kobo/.test(b.getAttribute('aria-label'))).click()");
  await app.until("document.querySelector('dialog[open]')");
  await app.run("[...document.querySelectorAll('dialog button')].find((b) => b.textContent.trim() === 'Set a price').click()");
  await app.until("document.querySelectorAll('dialog[open]').length === 2");
  const names = await app.run("[...document.querySelectorAll('dialog[open]')].map((d) => document.getElementById(d.getAttribute('aria-labelledby'))?.textContent)");
  assert.equal(names.length, 2);
  assert.ok(names[0] && names[1] && names[0] !== names[1], `each window is named by its own title: ${names}`);
});

// ---- The keyboard ----

// What describes the element that has the focus, and whether the ring around it can be seen.
const whereIsFocus = (app) => app.run(`(() => {
  const el = document.activeElement;
  const style = getComputedStyle(el);
  return {
    id: el.id, tag: el.tagName.toLowerCase(), skip: el.classList.contains('skip'), text: (el.getAttribute('aria-label') || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 40),
    region: el.closest('.top') ? (el.closest('#toolbar') ? 'toolbar' : 'bars') : el.closest('.side') ? 'sidebar' : el.closest('main') ? 'main' : el.closest('dialog') ? 'dialog' : 'other',
    ring: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2, focusVisible: el.matches(':focus-visible'),
  };
})()`);

e2e('the first Tab reaches the skip link, which moves the focus to the page without changing the screen', async (app) => {
  await app.goTo('#/books');
  await app.until("document.querySelector('main h1')?.textContent === 'Books'");
  await app.run('document.activeElement.blur()');
  await app.run("location.hash = '#/books'");
  const before = await app.run('location.hash');
  await app.run("document.querySelector('.skip').focus()");
  assert.equal((await whereIsFocus(app)).skip, true);
  await app.key('Enter');
  await settle();
  assert.equal(await app.run("document.activeElement.id"), 'view', 'the focus is on the page');
  assert.equal(await app.run('location.hash'), before, 'the address has not changed');
  assert.equal(await app.run("document.querySelector('main h1').textContent"), 'Books', 'and neither has the screen');
});

e2e('the first screen does not take the focus, so Tab begins at the top: the skip link, the bars, the toolbar, the sidebar, then the page', async (app) => {
  await app.run('window.desk.startSample().then(() => { AD.state.sample = true; AD.drawBars(); })');
  await app.until("document.querySelector('.bar')");
  await app.goTo('#/books');
  await app.until("document.querySelector('main h1')?.textContent === 'Books'");
  // Start again from the top of the page, as it is when it opens.
  await app.run("document.activeElement.blur(); document.body.setAttribute('tabindex', '-1'); document.body.focus(); document.body.removeAttribute('tabindex'); getSelection().removeAllRanges()");
  const stops = [];
  const tabbable = await app.run(`[...document.querySelectorAll('a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')].filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[popover]:not(:popover-open)')).length`);
  for (let i = 0; i < tabbable + 3; i += 1) {
    await app.key('Tab');
    const here = await whereIsFocus(app);
    if (i > 0 && here.skip) break; // round again
    stops.push(here);
  }
  assert.equal(stops[0].skip, true, 'the first stop is the skip link');
  const regions = stops.map((stop) => stop.region);
  const first = (region) => regions.indexOf(region);
  assert.ok(first('bars') > 0 && first('bars') < first('toolbar') && first('toolbar') < first('sidebar') && first('sidebar') < first('main'), `in the order they are drawn: ${[...new Set(regions)]}`);
  assert.deepEqual(stops.filter((s) => s.region === 'toolbar').map((s) => s.id), ['tb-goto', 'tb-new', 'tb-import', 'theme-button', 'tb-prefs', 'tb-help']);
  assert.equal(stops.filter((s) => s.region === 'sidebar').length, await app.run('window.ADScreens.SCREENS.length'), 'every screen is a stop in the sidebar');
  assert.equal(new Set(stops.map((s) => `${s.id}|${s.text}|${s.region}`)).size, stops.length, 'no stop comes twice, so nothing traps the focus');
  assert.equal(stops.length, tabbable, `every one of the ${tabbable} things that can be pressed or typed in is a stop`);
  assert.deepEqual(stops.filter((s) => !s.ring || !s.focusVisible).map((s) => s.text), [], 'and each shows where the focus is');
});

e2e('a window keeps the focus inside it, Escape closes it, and the focus goes back to what opened it', async (app) => {
  const openers = [
    ['#tb-prefs', "dialog#preferences[open]"],
    ['#tb-help', "dialog#help[open]"],
    ['#tb-goto', "dialog#palette[open]"],
  ];
  for (const [button, dialog] of openers) {
    await app.run(`document.querySelector(${JSON.stringify(button)}).focus()`);
    await app.key('Enter');
    await app.until(`document.querySelector(${JSON.stringify(dialog)})`, `${dialog} to open`);
    for (let i = 0; i < 40; i += 1) {
      await app.key('Tab', { shift: i % 5 === 4 });
      if (!(await app.run('Boolean(document.activeElement.closest("dialog[open]"))'))) assert.fail(`${dialog}: the focus left the window on Tab ${i + 1}`);
    }
    await app.key('Escape');
    await app.until(`!document.querySelector(${JSON.stringify(dialog)})`, `${dialog} to close`);
    assert.equal(await app.run('document.activeElement.id'), button.slice(1), `the focus is back on ${button}`);
  }
});

e2e('everything on the toolbar and the sidebar can be done with the keys: Enter or Space presses a button, Enter follows a link', async (app) => {
  await app.run("document.querySelector('#tb-prefs').focus()");
  await app.key(' ');
  await app.until("document.querySelector('dialog#preferences[open]')", 'Space to press the button');
  await app.key('Escape');
  await app.until("!document.querySelector('dialog#preferences')");
  await app.run("document.querySelector('#nav a[href=\"#/calendar\"]').focus()");
  await app.key('Enter');
  await app.until("location.hash === '#/calendar'", 'Enter to follow the link');
  assert.equal(await app.run('document.activeElement.id'), 'view', 'and the new screen has the focus');
  await app.run("document.querySelector('#theme-button').focus()");
  await app.key(' ');
  await app.until("document.querySelector('#theme-pop:popover-open')", 'Space to open the theme pop-up');
});

// ---- Windows high contrast, and a request for more contrast ----

e2e('Windows high contrast: the current screen, a chosen choice and the swatches can still be told apart, and everything keeps an edge', async (app) => {
  await app.run('window.desk.startSample().then(() => { AD.state.sample = true; AD.drawBars(); AD.refresh(); })');
  await settle(800);
  await app.media([{ name: 'forced-colors', value: 'active' }]);
  assert.equal(await app.run("matchMedia('(forced-colors: active)').matches"), true, 'the mode is on');
  const style = (selector, property) => app.run(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).${property}`);

  // The screen you are on is not told from the others by a colour that high contrast would take away.
  const here = await app.run("(() => { const a = document.querySelector('#nav a[aria-current=\"page\"]'); const b = document.querySelector('#nav a:not([aria-current])'); const s = getComputedStyle(a); const t = getComputedStyle(b); return { bg: s.backgroundColor, color: s.color, otherBg: t.backgroundColor, otherColor: t.color }; })()");
  assert.notEqual(here.bg, here.otherBg, 'the current screen has a different background');
  assert.notEqual(here.bg, here.color, 'and its words can be read on it');

  // Every button has an edge, even the toolbar's, whose edge is clear until this mode makes it show.
  const bare = await app.run(`[...document.querySelectorAll('button')].filter((b) => b.getClientRects().length && !b.classList.contains('link')).filter((b) => { const s = getComputedStyle(b); return s.borderTopStyle === 'none' || parseFloat(s.borderTopWidth) < 1; }).map((b) => b.id || b.className || b.textContent.trim().slice(0, 20))`);
  assert.deepEqual(bare, [], 'every button has an edge');
  assert.notEqual(await style('#tb-prefs', 'borderTopColor'), 'rgba(0, 0, 0, 0)', 'a toolbar button\'s edge shows');
  assert.ok(parseFloat(await style('#nav a[href="#/clashes"] .count', 'borderTopWidth')) >= 1, 'the count has an edge');

  // The focus ring is thick, and is the system's.
  await app.run("document.querySelector('#tb-help').focus()"); await app.key('Tab'); await app.key('Tab', { shift: true });
  const ring = await app.run("(() => { const s = getComputedStyle(document.activeElement); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; })()");
  assert.deepEqual(ring, { style: 'solid', width: 3 });

  // A choice that is on: Solid is pressed in the theme pop-up, and Glass is not.
  await app.click('#theme-button');
  await app.until("document.querySelector('#theme-pop:popover-open')");
  // The suite's picker marks the chosen option with a tick and, in forced colours, a system-coloured outline (not by colour alone).
  assert.notEqual(await style(OPTION('tb-picker', 'Look', 'solid'), 'outlineStyle'), await style(OPTION('tb-picker', 'Look', 'glass'), 'outlineStyle'), 'the chosen look looks different');
  await app.key('Escape');

  // The swatches keep their own colours, because the colour is what is being chosen.
  await app.run('window.desk.runCommand("customize-theme")');
  await app.until("document.querySelector('dialog#customize[open]')");
  const rows = await app.run("[...document.querySelectorAll('#customize .customize-row')].map((row) => [...row.querySelectorAll('.swatch[data-color]')].filter((s) => s.dataset.color).map((s) => getComputedStyle(s).backgroundColor))");
  assert.equal(rows.length, 3);
  for (const swatches of rows) assert.equal(new Set(swatches).size, swatches.length, `in a row, each swatch is its own colour: ${swatches}`);
  assert.equal(await app.run("getComputedStyle(document.querySelector('#customize [data-color=\"#e8590c\"]')).backgroundColor"), 'rgb(232, 89, 12)');
  await app.key('Escape');

  // The selected row in Go to.
  await app.key('k', { ctrl: true });
  await app.until("document.querySelector('dialog#palette[open]')");
  await app.until("document.querySelectorAll('#palette-list li').length > 5");
  assert.notEqual(await style('#palette-opt-0', 'backgroundColor'), await style('#palette-opt-1', 'backgroundColor'), 'the chosen row is marked');
  await app.key('Escape');

  assert.deepEqual(await audit(app), [], 'and the page is just as clean');
  await app.media([]);
  assert.equal(await app.run("matchMedia('(forced-colors: active)').matches"), false);
});

e2e('a request for more contrast makes the faint lines as strong as the quiet text, in a light theme and a dark one', async (app) => {
  const lines = () => app.run("(() => { const s = getComputedStyle(document.documentElement); return { line: s.getPropertyValue('--rule-strong').trim(), soft: s.getPropertyValue('--text-soft').trim() }; })()");
  const usual = await lines();
  assert.notEqual(usual.line, usual.soft);
  await app.media([{ name: 'prefers-contrast', value: 'more' }]);
  let more = await lines();
  assert.equal(more.line, more.soft, 'in the light theme');
  await app.run("window.desk.saveSettings({ theme: 'plum' }).then((s) => AD.applyLook(s))");
  await app.until("document.documentElement.dataset.theme === 'plum'");
  more = await lines();
  assert.equal(more.line, more.soft, 'and in a dark one');
});

// ---- The ring around what has the focus, as the real page draws it, in every theme ----

const rgbToHex = (text) => `#${text.match(/\d+/g).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;

e2e('in every theme, the ring around what has the focus can be seen where it is: on the toolbar, the sidebar, a bar and the page', async (app) => {
  const { blend, contrast } = require('../src/shared/brand');
  const { LIST, pageTokens, panelStops } = require('./helpers/theme-css.cjs');
  await app.run('window.desk.startSample().then(() => { AD.state.sample = true; AD.drawBars(); AD.refresh(); })');
  await app.until("document.querySelector('.bar button')");
  await app.goTo('#/books');
  await app.until("document.querySelector('main h1')?.textContent === 'Books'");
  const regions = [['toolbar', '#tb-prefs'], ['sidebar', '#nav a'], ['bar', '.bar button'], ['page', 'main button.primary']];
  const problems = [];
  for (const { id: name, tone } of LIST.themes) {
    await app.run(`AD.applyLook({ ...AD.currentLook(), theme: ${JSON.stringify(name)}, themeMode: ${JSON.stringify(tone)}, surface: 'solid' })`);
    const t = pageTokens(name);
    const grounds = {
      toolbar: panelStops(name), sidebar: panelStops(name),
      bar: [t.accent], page: [t.page, blend(t.page, t.text, 0.03), blend(t.page, t.text, 0.07)],
    };
    for (const [region, selector] of regions) {
      await app.key('Tab'); // the keys were last used, so what is focused next shows its ring
      const ring = await app.run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); const s = getComputedStyle(el); return { visible: el.matches(':focus-visible'), style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor }; })()`);
      if (!ring.visible || ring.style !== 'solid' || ring.width < 2) { problems.push(`${name}, ${region}: no ring (${JSON.stringify(ring)})`); continue; }
      for (const ground of grounds[region]) {
        const ratio = contrast(rgbToHex(ring.color), ground);
        if (ratio < 3) problems.push(`${name}, ${region}: the ring ${rgbToHex(ring.color)} on ${ground} is ${ratio.toFixed(2)} to 1`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

e2e('the toolbar never hides what has the focus, and a new screen starts at its top', async (app) => {
  await app.run('window.desk.startSample().then(() => AD.refresh())');
  await settle(800);
  const book = (await app.call('books')).find((b) => b.title === 'Tidewater');

  // A new screen starts at its top, whatever the last one was scrolled to.
  await app.goTo('#/clashes');
  await app.run('document.scrollingElement.scrollTo(0, 500)');
  assert.ok(await app.run('document.scrollingElement.scrollTop') > 100, 'the page can scroll');
  await app.run("location.hash = '#/books'");
  await app.until("location.hash === '#/books' && document.querySelector('main h1')?.textContent === 'Books'");
  assert.equal(await app.run('document.scrollingElement.scrollTop'), 0, 'the next screen starts at its top');

  // Tab through a tall page: each stop is wholly below the toolbar and wholly on the screen (WCAG 2.2, Focus Not Obscured).
  await app.goTo(`#/book/${book.id}`);
  await app.until("document.querySelector('.editions')");
  await app.run("document.activeElement.blur(); document.body.setAttribute('tabindex', '-1'); document.body.focus(); document.body.removeAttribute('tabindex'); document.scrollingElement.scrollTo(0, 0)");
  const hidden = [];
  let stops = 0;
  for (let i = 0; i < 120; i += 1) {
    await app.key('Tab');
    // A control is wholly in view. A region taller than the screen (the store grid) only has to be partly in view, as it cannot be more.
    const here = await app.run(`(() => { const el = document.activeElement; const box = el.getBoundingClientRect(); const top = document.getElementById('top').getBoundingClientRect().bottom; const tall = box.height > 150; return { skip: el.classList.contains('skip'), name: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30), under: tall ? box.bottom <= top : box.top < top - 1, off: tall ? box.top >= innerHeight : box.bottom > innerHeight + 1, inMain: Boolean(el.closest('main')) }; })()`);
    if (i > 0 && here.skip) break;
    stops += 1;
    if (here.inMain && (here.under || here.off)) hidden.push(`${here.name}: ${here.under ? 'under the toolbar' : 'off the screen'}`);
  }
  assert.ok(stops > 40, `a tall page has many stops (${stops})`);
  assert.deepEqual(hidden, []);
});

e2e('Closing never loses work: something typed is asked about on Esc, Cancel and closing the app, and an untouched window just closes', async (app) => {
  const open = async () => {
    await app.run('void AD.addBook()');
    await app.until("document.querySelector('dialog[open] form input')", 'the form');
  };
  const asking = () => app.until("document.querySelector('#guard-ask')", 'the question');
  const answered = () => app.until("!document.querySelector('#guard-ask')", 'the question to go');
  const type = () => app.run("(() => { const el = document.querySelector('dialog[open] form input'); el.focus(); el.value = 'Half a title'; el.dispatchEvent(new Event('input', { bubbles: true })); })()");
  const typed = () => app.run("document.querySelector('dialog[open] form input')?.value");

  await open();
  await app.key('Escape');
  await app.until("!document.querySelector('dialog[open]')", 'an untouched form to close on Escape');

  await open();
  await type();
  await app.key('Escape');
  await asking();
  await app.click('#guard-keep');
  await answered();
  assert.equal(await typed(), 'Half a title', 'kept after Escape');

  await app.click('dialog[open] [data-dismiss]');
  await asking();
  await app.click('#guard-keep');
  await answered();
  assert.equal(await typed(), 'Half a title', 'kept after Cancel');

  if (process.platform !== 'win32') {
    app.terminate();
    await asking();
    await app.click('#guard-keep');
    await answered();
    assert.equal(await typed(), 'Half a title', 'the app stayed open');
  }

  await app.click('dialog[open] [data-dismiss]');
  await asking();
  await app.click('#guard-discard');
  await app.until("!document.querySelector('dialog[open]')", 'the form to go once thrown away');
});

test('what was typed is kept when the app is ended without being asked, and put back where it was typed', { skip: !enabled && 'run npm run test:e2e (or set RTAD_E2E=1) to try the real app', timeout: 90_000 }, async () => {
  const fs = require('node:fs');
  const userData = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'rt-author-desk-draft-'));
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const title = "document.querySelector('dialog[open] form input')";
  let app = await launch({ userData });
  const endAndStartAgain = async () => { await wait(1200); app.kill(); await app.close(); app = await launch({ userData }); };
  try {
    await app.run('void AD.addBook()');
    await app.until(title, 'the form');
    await app.run(`(() => { const el = ${title}; el.focus(); el.value = 'Half a title'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await endAndStartAgain();
    await app.until("document.querySelector('[data-draft=go]')", 'the offer to get it back');
    assert.match(await app.run("document.querySelector('dialog[open]').textContent"), /Half a title/);
    await app.click('[data-draft=go]');
    await app.until("!document.querySelector('dialog[open]')", 'the offer to close');
    await app.run('void AD.addBook()');
    await app.until(`${title}?.value === 'Half a title'`, 'the words to be put back');
    await app.until("document.querySelector('#draft-back')", 'the line saying so');
    await app.key('Escape');
    await app.until("document.querySelector('#guard-ask')", 'the question, since it is still not saved');
    await app.click('#guard-discard');
    await app.until("!document.querySelector('dialog[open]')", 'the form to go');
    await endAndStartAgain();
    await wait(1000);
    assert.equal(await app.run("Boolean(document.querySelector('[data-draft=go]'))"), false, 'what was thrown away is not offered again');
    assert.deepEqual(app.problems, []);
  } finally {
    await app.close();
    fs.rmSync(userData, { recursive: true, force: true });
  }
});

e2e('What\u2019s new: Help shows this version\u2019s notes, and Close puts them away', async (app) => {
  await app.run("AD.showWhatsNew(false)");
  await app.until("[...document.querySelectorAll('dialog[open] h1, dialog[open] h2')].some((h) => h.textContent.includes('new in RT Author Desk'))", 'the notes to open');
  assert.ok(await app.run("document.querySelectorAll('dialog[open] li').length > 0"), 'there is something to read');
  await app.run("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === 'Close').click()");
  await app.until("!document.querySelector('dialog[open]')", 'the notes to close');
});

manual('What\u2019s new opens by itself once after an update, and not again', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-new-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), '{ "welcomed": true, "seenVersion": "1.0.0" }\n');
  const open = "Boolean(document.querySelector('dialog[open]')) && document.querySelector('dialog[open]').textContent.includes('new in RT Author Desk')";
  let app = await launch({ userData: dir });
  try {
    await app.until(open, 'the notes to open by themselves');
    assert.equal(settingsOf(dir).seenVersion, require('../package.json').version);
  } finally {
    await app.close();
  }
  app = await launch({ userData: dir });
  try {
    await app.until("document.querySelector('main h1')", 'the app to draw');
    assert.equal(await app.run(open), false, 'not shown twice');
  } finally {
    await app.close();
  }
});

e2e('a book keeps its history, a change can be put back, and the app comes back to where you were', async (first) => {
  const book = await first.call('saveBook', { title: 'Tidewater' });
  const edition = await first.call('saveEdition', { book_id: book.id, format: 'ebook' });
  await first.call('saveListing', { edition_id: edition.id, store_id: 'store-kobo', status: 'live' });
  await first.call('saveBook', { id: book.id, title: 'Tide Water' });
  await first.goTo(`#/book/${book.id}`);
  await first.until("document.querySelector('#listed')", 'where it has been listed');
  assert.match(await first.run("document.querySelector('#view').textContent"), /Listed, live/);
  await first.click('#book-history');
  await first.until("document.querySelector('dialog .history button')", 'the history');
  assert.match(await first.run("document.querySelector('dialog .history').textContent"), /Title: Tidewater → Tide Water/);
  await first.click('dialog .history button');
  await first.until("document.querySelector('#view h1')?.textContent === 'Tidewater'", 'the title to come back');
  assert.equal((await first.call('books'))[0].title, 'Tidewater');
}, {});

test('the app opens again on the screen and book you left, with the list filtered as it was', { skip: !enabled && 'run npm run test:e2e (or set RTAD_E2E=1) to try the real app', timeout: 90_000 }, async (t) => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-place-'));
  t.after(() => { try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* the system's cleanup */ } });
  let app = await launch({ userData });
  const book = await app.call('saveBook', { title: 'Tidewater' });
  await app.goTo('#/books');
  await app.until("document.querySelector('#filter-text')", 'the list');
  await app.fill('#filter-text', 'tide');
  await app.goTo(`#/book/${book.id}`);
  await app.until("document.querySelector('#view h1')?.textContent === 'Tidewater'", 'the book');
  await new Promise((r) => setTimeout(r, 1500)); // the page's storage is written a moment later
  await app.close();

  app = await launch({ userData });
  try {
    await app.until("document.querySelector('#view h1')?.textContent === 'Tidewater'", 'the book to be there again');
    await app.goTo('#/books');
    await app.until("document.querySelector('#filter-text')?.value === 'tide'", 'the filter as it was left');
    await app.goTo(`#/book/${book.id}`);
    await app.call('removeBook', { id: book.id });
    await new Promise((r) => setTimeout(r, 1500));
  } finally {
    await app.close();
  }
  app = await launch({ userData });
  try {
    await app.until("document.querySelector('#view h1')?.textContent === 'Your desk'", 'the Desk, since the book has gone');
    assert.deepEqual(app.problems, []);
  } finally {
    await app.close();
  }
});
