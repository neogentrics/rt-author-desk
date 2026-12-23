'use strict';
// "Export for upload" (#48).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApi } = require('../src/main/api');
const { exportForUpload, safe } = require('../src/main/upload-export');
const { Library } = require('../src/main/storage/library');

test('upload: a folder with the files the store takes and the details, and what is missing is said', () => {
  const now = () => new Date('2026-12-23T12:00:00Z');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-test-'));
  const library = new Library(path.join(dir, 'lib'), { now }).open();
  const api = createApi(library, { now });
  const ok = (name, args) => { const got = api.call(name, args); assert.ok(got.ok, got.message); return got.value; };
  const book = ok('saveBook', { title: 'Made Up: A Test?', description: 'A made-up book.', keywords: 'one, two' });
  const edition = ok('saveEdition', { book_id: book.id, format: 'paperback', upload_files: '{"cover":"/etc/passwd"}' });
  assert.equal(library.get('editions', edition.id).upload_files, '{}', 'the window cannot say where a file is');
  ok('saveEdition', { book_id: book.id, format: 'audiobook' });
  const cover = path.join(dir, 'cover.pdf');
  fs.writeFileSync(cover, 'cover');
  library.put('editions', { id: edition.id, upload_files: JSON.stringify({ cover, interior: path.join(dir, 'gone.pdf') }) });
  const done = exportForUpload(library, { bookId: book.id, storeId: 'store-kdp' }, dir);
  assert.equal(path.basename(done.folder), 'Made Up A Test - Amazon KDP');
  assert.deepEqual(done.copied, [path.join('paperback', 'cover - cover.pdf')]);
  const text = fs.readFileSync(path.join(done.folder, 'what to paste.txt'), 'utf8');
  assert.match(text, /STILL MISSING/);
  assert.match(text, /interior \(print pages\) is no longer at/);
  assert.match(text, /no price is set for Amazon KDP/);
  assert.match(text, /A made-up book\./);
  assert.doesNotMatch(text, /AUDIOBOOK/, 'KDP is not sent an audiobook');
  assert.match(exportForUpload(library, { bookId: book.id, storeId: 'store-kdp' }, dir).folder, /\(2\)$/, 'an earlier folder is never written over');
  assert.equal(safe('a/b\\c:'), 'a b c');
  library.close();
});
