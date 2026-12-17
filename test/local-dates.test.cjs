'use strict';
// A time the app stored (in UTC) is shown as the day it was where the person is. West of UTC, an evening is already tomorrow in UTC, so these
// run in US Central, at 10:46 at night on 16 December, which is 04:46 on the 17th in UTC.
process.env.TZ = 'America/Chicago';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { BookImporter, guessMapping } = require('../src/main/books-import');
const { Catalog } = require('../src/main/catalog');
const { Importer } = require('../src/main/importer');
const { Library } = require('../src/main/storage/library');
const { Trash } = require('../src/main/trash');

const now = () => new Date('2026-12-17T04:46:00Z');
function withLibrary(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-test-'));
  const library = new Library(dir, { now }).open();
  try {
    assert.equal(now().getDate(), 16, 'this test only means something west of UTC');
    run(library);
  } finally {
    library.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const stored = (library, table) => library.db.prepare(`SELECT created_at FROM ${table}`).get().created_at;

test('a sales report imported in the evening was imported today', () => withLibrary((library) => {
  const importer = new Importer(library, { locale: 'en-US' });
  const file = Buffer.from('Title,Month,Royalty,Currency\nTest Harbor,2026-11,6.30,USD\n');
  const look = () => {
    const opened = importer.openColumns(file, 'made-up.csv');
    return importer.previewColumns({ id: opened.id, sheet: opened.sheets[0].name, storeId: 'store-kobo', mapping: opened.sheets[0].guess, options: {} });
  };
  importer.accept({ previewId: look().previewId });
  assert.equal(importer.reports()[0].importedOn, '2026-12-16');
  const again = look();
  assert.equal(again.alreadyImported.on, '2026-12-16');
  assert.throws(() => importer.accept({ previewId: again.previewId }), /already imported this exact file on 2026-12-16\./);
  assert.equal(stored(library, 'report_files'), '2026-12-17T04:46:00.000Z', 'what is stored does not change');
}));

test('a list of books brought in during the evening was brought in today, and a date typed in it is untouched', () => withLibrary((library) => {
  const importer = new BookImporter(library);
  const file = importer.open(Buffer.from('Title,Release date\nTest Lantern,2026-12-17\n'), 'made-up.csv');
  importer.accept({ id: file.id, mapping: guessMapping(file.headers), options: {}, maps: {} });
  assert.equal(importer.history()[0].on, '2026-12-16');
  assert.equal(stored(library, 'catalog_imports'), '2026-12-17T04:46:00.000Z');
}));

test('something put in the Trash in the evening was removed today', () => withLibrary((library) => {
  const trash = new Trash(library, { now });
  trash.removeBook(new Catalog(library).saveBook({ title: 'Test Kite' }).id);
  assert.equal(trash.list()[0].removedOn, '2026-12-16');
  assert.equal(stored(library, 'trash_items'), '2026-12-17T04:46:00.000Z');
}));

test('no stored time is turned into a date by cutting it short', () => {
  const dir = path.join(__dirname, '..', 'src', 'main');
  for (const name of fs.readdirSync(dir, { recursive: true }).filter((n) => n.endsWith('.js'))) {
    assert.doesNotMatch(fs.readFileSync(path.join(dir, name), 'utf8'), /(_at|At)\.slice\(0, ?10\)/, `${name}: use localDay from shared/dates`);
  }
});
