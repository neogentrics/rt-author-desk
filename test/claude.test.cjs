'use strict';
// Connect Claude (#62): what it gives out, and the channel to it.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApi } = require('../src/main/api');
const { Claude } = require('../src/main/claude');
const { TOOLS, askApp } = require('../src/main/claude/bridge');
const { serverEntry } = require('../src/main/claude/setup');
const { createTools } = require('../src/main/claude/tools');
const { Library } = require('../src/main/storage/library');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rtad-claude-test-'));
function start() {
  const library = new Library(temp()).open();
  const api = createApi(library);
  const ok = (name, args) => { const got = api.call(name, args); assert.ok(got.ok, got.message); return got.value; };
  const book = ok('saveBook', { title: 'Made Up', description: 'A made-up book.' });
  const edition = ok('saveEdition', { book_id: book.id, format: 'ebook' });
  library.put('editions', { id: edition.id, upload_files: JSON.stringify({ cover: '/home/someone/secret-folder/cover.png' }) });
  const listing = ok('saveListing', { edition_id: edition.id, store_id: 'store-kdp', status: 'live' });
  ok('setPrice', { listingId: listing.id, marketplace: 'US', currency: 'USD', amount: '4.99', fromDate: '2026-01-01' });
  return { library, book };
}

test('claude: nothing while it is off or no library is open, and money only when that is switched on too', async () => {
  const { library, book } = start();
  const access = { on: false, money: false };
  let open = library;
  const ask = createTools({ library: () => open, access });
  await assert.rejects(ask('get_library'), /turned off/);
  access.on = true;
  assert.equal((await ask('get_library')).books[0].title, 'Made Up');
  const got = await ask('get_book', { book_id: book.id });
  assert.deepEqual(got.editions[0].listings[0].prices, [{ marketplace: 'US', amount: '4.99', currency: 'USD' }]);
  assert.doesNotMatch(JSON.stringify(got), /secret-folder/, 'where files are is not passed on');
  await assert.rejects(ask('get_earnings'), /not let Claude read sales/);
  access.money = true;
  assert.ok((await ask('get_earnings')).currencies);
  await assert.rejects(ask('removeBook'), /Unknown tool/);
  await assert.rejects(ask('constructor'), /Unknown tool/);
  open = null;
  await assert.rejects(ask('list_clashes'), /No library is open/);
  assert.ok(TOOLS.every((tool) => tool.annotations.readOnlyHint));
  library.close();
});

test('claude: the channel answers only with its key, and closes when switched off', async () => {
  const { library } = start();
  const dir = temp();
  // The channel itself works on any system; the switch is offered on Windows, so the test says it is there.
  const claude = new Claude({ dir, library: () => library, desktopFiles: () => [], findCode: () => null, spawn, platform: 'win32' });
  assert.equal(claude.status().on, false, 'off until the author turns it on');
  await claude.set({ on: true });
  assert.equal(claude.status().error, '');
  assert.equal((await askApp(dir, 'get_library', {})).books.length, 1);
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'connector.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'connector.json'), JSON.stringify({ ...info, token: 'f'.repeat(64) }));
  await assert.rejects(askApp(dir, 'get_library', {}), /reachable/);
  await claude.set({ on: false });
  assert.ok(!fs.existsSync(path.join(dir, 'connector.json')));
  library.close();
});

test('claude: elsewhere than Windows it cannot be switched on', async () => {
  const claude = new Claude({ dir: temp(), library: () => null, desktopFiles: () => [], findCode: () => null, spawn, platform: 'linux' });
  assert.equal((await claude.set({ on: true })).on, false);
  await assert.rejects(claude.add('desktop'), /Windows/);
  claude.close();
});

test('claude: the Windows helper passes a request to the open app and answers for a closed one', { skip: process.platform !== 'win32' && 'Windows only', timeout: 120_000 }, async () => {
  const { library } = start();
  const dir = temp();
  const claude = new Claude({ dir, library: () => library, desktopFiles: () => [], findCode: () => null, spawn });
  await claude.set({ on: true });
  const { command, args } = serverEntry({ dir });
  const run = () => new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { err += c; });
    child.on('error', reject);
    child.on('close', () => (out ? resolve(out.trim().split('\n').map((l) => JSON.parse(l))) : reject(new Error(err || 'no answer'))));
    child.stdin.end(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_library', arguments: {} } })}\n`);
  });
  const [open] = await run();
  assert.match(open.result.content[0].text, /Made Up/);
  await claude.set({ on: false });
  const [shut] = await run();
  assert.ok(shut.result.isError);
  library.close();
});
