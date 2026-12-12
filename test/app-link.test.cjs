'use strict';
// App Link: this app's side of it. These talk over real sockets between two copies of the code, with one standing in for another Recon Towers app,
// so what is proved is what goes over the wire. What can't be proved here is a link between two installed apps.
// The rules: it is off until it is turned on, nothing is linked without the person's click here, and nothing from the library, the vault or the
// money is reachable over it, whoever is linked.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ACCEPTS, AppLink, KINDS, METHODS, PROTOCOL, call } = require('../src/main/app-link');
const { Linking, questionFor } = require('../src/main/linking');
const { Settings } = require('../src/main/settings');
const { DEFAULT_SETTINGS, cleanSettings } = require('../src/shared/themes');

const root = path.join(__dirname, '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `rtad-${name}-`));
// The system's encrypted storage, as a stand-in that scrambles what it is given, so a test can see that a key never lands in a file as it is.
const keeper = (available = true) => ({ available: () => available, seal: (text) => Buffer.from(text, 'utf8').reverse(), open: (bytes) => Buffer.from(bytes).reverse().toString('utf8') });
const asks = [];
const ASKED = (answer = true) => async (who) => { asks.push(who); return typeof answer === 'function' ? answer(who) : answer; };

// This app, made the way main.js makes it, with the switch where the test wants it.
function makeThis({ on = false, answer = true, safe = true } = {}) {
  const userData = tmp('data');
  const shared = tmp('shared');
  const settings = new Settings(userData);
  if (on) settings.save({ appLink: true });
  const linking = new Linking({ settings, keeper: keeper(safe), ask: ASKED(answer), root: userData, home: userData, version: '9.9.9', platform: process.platform });
  linking.sharedFolder = () => shared;
  return { userData, shared, settings, linking };
}

// Another Recon Towers app, as far as App Link goes: its own folder for its socket, and the shared folder where it leaves its file.
function makeOther(shared, id = 'rt-story-tracker', name = 'RT Story Tracker') {
  let links = {};
  const server = new AppLink({ id, name, folder: shared, dataDir: tmp('other'), version: '3.16.0', load: () => links, save: (next) => { links = next; }, ask: async () => true });
  return { server, links: () => links };
}

const cleanups = [];
test.after(async () => { for (const stop of cleanups) await stop(); });
const track = (linking) => { cleanups.push(() => linking.stop()); return linking; };

test('App Link is off unless the setting is a real yes, and the window may turn it on and off', () => {
  assert.equal(DEFAULT_SETTINGS.appLink, false);
  assert.equal(cleanSettings({}).appLink, false);
  assert.equal(cleanSettings(null).appLink, false, 'a damaged settings file leaves it off');
  assert.equal(cleanSettings({ appLink: true }).appLink, true);
  for (const odd of [1, 'true', 'yes', [], {}, null, undefined, 'on']) assert.equal(cleanSettings({ appLink: odd }).appLink, false, JSON.stringify(odd));
  const dir = tmp('settings');
  const settings = new Settings(dir);
  assert.equal(settings.values.appLink, false);
  settings.saveFromWindow({ appLink: true });
  assert.equal(new Settings(dir).values.appLink, true, 'it is still on after a restart');
  settings.saveFromWindow({ appLink: 'maybe' });
  assert.equal(settings.values.appLink, true, 'a value that is not true or false is ignored, and the choice stands');
  settings.saveFromWindow({ theme: 'system' });
  assert.equal(settings.values.appLink, true, 'changing something else does not touch it');
  settings.saveFromWindow({ appLink: false });
  assert.equal(new Settings(dir).values.appLink, false);
});

test('while it is off nothing listens, nothing is written to the shared folder, and another app can find nothing', async () => {
  const mine = makeThis({ on: false });
  track(mine.linking);
  await mine.linking.apply();
  assert.equal(mine.linking.server, null);
  assert.equal(fs.existsSync(mine.shared) ? fs.readdirSync(mine.shared).length : 0, 0, 'no presence file, and no folder of its own');
  const other = makeOther(mine.shared);
  assert.deepEqual(await other.server.found(), [], 'nothing to find');
  await assert.rejects(other.server.pairWith('rt-author-desk'), (error) => error.code === 'not_running');
  assert.equal(asks.length, 0, 'the person was never asked, because nothing could ask');
});

test('turned on, it listens and says what it is; turned off, the file goes and nothing answers', async () => {
  const mine = makeThis({ on: false });
  track(mine.linking);
  const other = makeOther(mine.shared);
  mine.settings.save({ appLink: true });
  await mine.linking.apply();
  await mine.linking.apply(); // applying twice changes nothing
  const file = path.join(mine.shared, 'rt-author-desk.json');
  assert.ok(fs.existsSync(file));
  const [found] = await other.server.found();
  assert.deepEqual({ id: found.id, name: found.name, version: found.version, protocol: found.protocol, accepts: found.accepts, kinds: found.kinds }, { id: 'rt-author-desk', name: 'RT Author Desk', version: '9.9.9', protocol: 1, accepts: [], kinds: [] });
  const hello = await call(found.endpoint, 'hello', {});
  assert.deepEqual(Object.keys(hello).sort(), ['accepts', 'app', 'kinds', 'minProtocol', 'name', 'protocol', 'version'], 'hello says only who this is and how to talk to it');
  assert.deepEqual([ACCEPTS, KINDS, PROTOCOL], [[], [], 1]);
  mine.settings.save({ appLink: false });
  await mine.linking.apply();
  assert.equal(fs.existsSync(file), false);
  await assert.rejects(call(found.endpoint, 'hello', {}), (error) => error.code === 'not_running');
});

test('nothing is linked without a click here: a request is only a question, and a no, a silence and a repeat all leave it unlinked', async () => {
  asks.length = 0;
  const no = makeThis({ on: true, answer: false });
  track(no.linking);
  await no.linking.apply();
  const other = makeOther(no.shared);
  // Another app's "Link all" is this: it opens the app, and asks. Asking as often as it likes never links anything.
  for (let i = 0; i < 3; i += 1) await assert.rejects(other.server.pairWith('rt-author-desk'), (error) => error.code === 'declined');
  assert.equal(asks.length, 1, 'the person was asked once, and a repeat straight after a no isn\'t put to them again');
  assert.deepEqual(no.linking.status().linked, []);
  assert.deepEqual(other.links(), {}, 'and the other app holds no key');
  assert.equal(fs.existsSync(path.join(no.userData, 'app-links.bin')), false, 'nothing was written');
});

test('a yes links the two, the key is never kept in the open, and what the name says is cleaned and quoted for the person to read', async () => {
  asks.length = 0;
  const yes = makeThis({ on: true, answer: true });
  track(yes.linking);
  await yes.linking.apply();
  const other = makeOther(yes.shared, 'rt-story-tracker', 'RT Story Tracker\u202E\u0000');
  await other.server.pairWith('rt-author-desk');
  assert.deepEqual(asks, [{ id: 'rt-story-tracker', name: 'RT Story Tracker' }], 'asked once, with the name cleaned of anything that hides or reverses text');
  const key = Object.values(other.links())[0].key;
  assert.match(key, /^[0-9a-f]{64}$/);
  const kept = fs.readFileSync(path.join(yes.userData, 'app-links.bin'));
  assert.ok(!kept.toString('latin1').includes(key) && !kept.toString('utf8').includes(key), 'the key is in the file only in the system\'s sealed form');
  assert.deepEqual(yes.linking.status(), { on: true, safe: true, linked: [{ id: 'rt-story-tracker', name: 'RT Story Tracker' }] });
  assert.ok(!JSON.stringify(yes.linking.status()).includes(key), 'Preferences is never given a key');

  // Linked: it can ask what this app is doing, and the answer is nothing; it can't send a document; unlinking forgets on both sides.
  const [me] = await other.server.found();
  assert.deepEqual(await call(me.endpoint, 'status', { app: 'rt-story-tracker', key }), { state: 'idle' });
  await assert.rejects(call(me.endpoint, 'open_document', { app: 'rt-story-tracker', key, name: 'x.md', text: '# x' }), (error) => error.code === 'not_allowed');
  await assert.rejects(call(me.endpoint, 'status', { app: 'rt-story-tracker', key: 'f'.repeat(64) }), (error) => error.code === 'not_linked', 'a wrong key');
  await assert.rejects(call(me.endpoint, 'status', { app: 'someone-else', key }), (error) => error.code === 'not_linked', 'a key under another name');
  await other.server.unlink('rt-author-desk');
  assert.deepEqual(yes.linking.status().linked, []);
  await assert.rejects(call(me.endpoint, 'status', { app: 'rt-story-tracker', key }), (error) => error.code === 'not_linked', 'the key stopped working');
});

test('the person can remove a link in Preferences, and the other app is told', async () => {
  const mine = makeThis({ on: true });
  track(mine.linking);
  await mine.linking.apply();
  const other = makeOther(mine.shared);
  await other.server.pairWith('rt-author-desk');
  assert.equal(mine.linking.status().linked.length, 1);
  const after = await mine.linking.remove('rt-story-tracker');
  assert.deepEqual(after.linked, []);
  await assert.rejects(call((await other.server.found())[0].endpoint, 'status', { app: 'rt-story-tracker', key: Object.values(other.links())[0].key }), (error) => error.code === 'not_linked');
  assert.deepEqual((await mine.linking.remove('../../etc')).linked, [], 'an id that is not an id is ignored');
});

test('where there is no safe place for a key, nothing is linked and the person is not even asked', async () => {
  asks.length = 0;
  const unsafe = makeThis({ on: true, safe: false });
  track(unsafe.linking);
  await unsafe.linking.apply();
  const other = makeOther(unsafe.shared);
  await assert.rejects(other.server.pairWith('rt-author-desk'), (error) => error.code === 'no_safe_store');
  assert.equal(asks.length, 0);
  assert.equal(unsafe.linking.status().safe, false);
  assert.equal(fs.existsSync(path.join(unsafe.userData, 'app-links.bin')), false);
});

test('only five requests are answered, and nothing else is, even for a linked app that asks for what this app keeps', async () => {
  assert.deepEqual(METHODS, ['hello', 'pair', 'open_document', 'unlink', 'status']);
  const mine = makeThis({ on: true });
  track(mine.linking);
  await mine.linking.apply();
  const other = makeOther(mine.shared);
  await other.server.pairWith('rt-author-desk');
  const key = Object.values(other.links())[0].key;
  const [me] = await other.server.found();
  // Every way another app might ask for something: the requests other apps have, and ones that name what this app holds.
  const wanted = ['facts', 'get_fact', 'fact', 'list', 'get', 'query', 'search', 'export', 'backup', 'library', 'books', 'editions', 'sales', 'royalties', 'prices', 'costs', 'accounts', 'logins', 'vault', 'passwords', 'money', 'settings', 'read_file', 'shell', '__proto__', 'constructor', 'toString', ''];
  for (const method of wanted) {
    await assert.rejects(call(me.endpoint, method, { app: 'rt-story-tracker', key, fact: 'royalties', params: { book: 1 } }), (error) => error.code === 'unknown_method', `"${method}" is not answered`);
  }
  // What the five can say is only this.
  assert.deepEqual(await call(me.endpoint, 'status', { app: 'rt-story-tracker', key }), { state: 'idle' });
  assert.deepEqual(Object.keys(await call(me.endpoint, 'hello', {})).sort(), ['accepts', 'app', 'kinds', 'minProtocol', 'name', 'protocol', 'version']);
});

test('the library, the vault and the money are not reachable over App Link, because the code that answers it never loads them', () => {
  // The files that make up App Link here are loaded on their own, in a fresh program, and every file of this app that they pull in is listed.
  const script = `
    require(${JSON.stringify(path.join(root, 'src/main/app-link.js'))});
    require(${JSON.stringify(path.join(root, 'src/main/linking.js'))});
    console.log(JSON.stringify(Object.keys(require.cache).filter((f) => !f.includes('node_modules')).map((f) => require('path').relative(${JSON.stringify(root)}, f).split(require('path').sep).join('/')).sort()));`;
  const loaded = JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } }));
  assert.deepEqual(loaded, ['src/main/app-link.js', 'src/main/installed.js', 'src/main/linking.js', 'src/shared/suite-apps.js'],
    'App Link loads only itself, the installed list and the list of Recon Towers apps. A file added here has to be argued for: it must not be able to reach the library, the vault, accounts or money');
  // And the app gives it none of them: its only inputs are the settings, the system's key storage, the question to ask and where to keep files.
  const main = fs.readFileSync(path.join(root, 'src/main/main.js'), 'utf8');
  const made = /new Linking\(\{([^}]*)\}\)/.exec(main)?.[1] ?? '';
  assert.ok(made, 'main.js makes it');
  for (const name of ['real', 'sample', 'library', 'active', 'api', 'vault']) assert.ok(!new RegExp(`\\b${name}\\b`).test(made), `it is not given "${name}"`);
  const ipc = [...main.matchAll(/ipcMain\.handle\('(desk:app-link[^']*)'/g)].map((m) => m[1]);
  assert.deepEqual(ipc, ['desk:app-link', 'desk:app-link-remove'], 'the window can only see whether it is on and which apps are linked, and remove a link');
});

test('the question puts the app\'s own claim in quotes, says what is and isn\'t shared, and is a no unless Link is chosen', () => {
  const known = questionFor({ id: 'rt-story-tracker', name: 'RT Story Tracker' }, { known: true });
  assert.deepEqual([known.buttons, known.defaultId, known.cancelId], [['Link', 'Not now'], 1, 1], 'Escape and the default are both "Not now"');
  assert.match(known.detail, /“RT Story Tracker” is asking to link with RT Author Desk\./);
  assert.match(known.detail, /does not share your books, sales, royalties, accounts or logins/);
  assert.match(known.detail, /only if you opened RT Story Tracker and clicked Link there just now/);
  const stranger = questionFor({ id: 'not-one-of-ours', name: 'RT Story Tracker' }, { known: false });
  assert.match(stranger.detail, /isn’t one of the Recon Towers apps this app knows \(its id is “not-one-of-ours”\)/);
});

test('hostile requests do not get through: bad ids, names and lines are refused without a link', async () => {
  const mine = makeThis({ on: true });
  track(mine.linking);
  await mine.linking.apply();
  const other = makeOther(mine.shared);
  const [me] = await other.server.found();
  for (const bad of [{ app: '', name: 'x' }, { app: 'RT', name: 'x' }, { app: '../x', name: 'x' }, { app: 'rt-author-desk', name: 'x' }, { app: 'rt-story-tracker', name: '' }, { app: 'rt-story-tracker', name: '\u0000\u202E' }]) {
    await assert.rejects(call(me.endpoint, 'pair', bad), (error) => error.code === 'bad_request', JSON.stringify(bad));
  }
  await assert.rejects(call(me.endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker', protocol: 1000, minProtocol: 999 }), (error) => error.code === 'needs_update');
  assert.deepEqual(mine.linking.status().linked, []);
});

// ---- Started by another app's Link all: `--link-all=<id>` (src/main/link-all-flag.js) ----
const { linkAllFrom } = require('../src/main/link-all-flag');
const ST = { asked: true, id: 'rt-story-tracker', name: 'RT Story Tracker' };

test('the argument: --link-all=id and --link-all id both name the asking app, only the suite\'s own apps are named, and without it nothing is asked', () => {
  assert.deepEqual(linkAllFrom(['electron', '.', '--link-all=rt-story-tracker']), ST);
  assert.deepEqual(linkAllFrom(['electron', '.', '--link-all', 'rt-story-tracker']), ST);
  assert.deepEqual(linkAllFrom(['--no-sandbox', '--link-all=rt-markdown-reader', '--other']), { asked: true, id: 'rt-markdown-reader', name: 'RT Markdown Reader' });
  const nobody = { asked: true, id: '', name: '' };
  for (const [what, argv] of [['an id that is not one of the suite\'s', ['--link-all=some-other-thing']], ['the same, in two words', ['--link-all', 'some-other-thing']],
    ['an id that is not an id', ['--link-all=../../x']], ['no id', ['--link-all']], ['an empty id', ['--link-all=']], ['this app itself', ['--link-all=rt-author-desk']],
    ['a name in place of an id', ['--link-all=RT Story Tracker']], ['a path that follows it', ['--link-all', '/home/x/book.md']]]) {
    assert.deepEqual(linkAllFrom(argv), nobody, `${what}: asked, but names nobody`);
  }
  for (const [what, argv] of [['no argument', ['electron', '.']], ['nothing', []], ['not a list', undefined], ['a different argument', ['--link-all-the-things=rt-story-tracker']],
    ['the id alone', ['rt-story-tracker']], ['a file that is called that', ['/tmp/--link-all=rt-story-tracker']]]) {
    assert.deepEqual(linkAllFrom(argv), { asked: false, id: '', name: '' }, what);
  }
});

test('started with the argument and App Link off: one question, and a yes turns it on and agrees to that one app, once, for two minutes', async () => {
  asks.length = 0;
  const mine = makeThis({ on: false, answer: false }); // the ordinary question says no, so only the agreement can link
  track(mine.linking);
  const other = makeOther(mine.shared);
  assert.deepEqual(await other.server.found(), [], 'before the click nothing listens');
  const questions = [];
  assert.equal(await mine.linking.startedByLinkAll(ST, async (who) => { questions.push(who); return true; }), 'turned-on');
  assert.deepEqual(questions, [{ id: 'rt-story-tracker', name: 'RT Story Tracker' }], 'asked once, naming the app');
  assert.equal(mine.settings.values.appLink, true);
  assert.ok(mine.linking.server, 'and now it listens');
  await other.server.pairWith('rt-author-desk');
  assert.equal(asks.length, 0, 'that app\'s request to link was not asked about a second time');
  assert.equal(mine.linking.status().linked.length, 1);
  // Used once: asking again is an ordinary question, and the answer there is no.
  await mine.linking.remove('rt-story-tracker');
  await assert.rejects(other.server.pairWith('rt-author-desk'), (error) => error.code === 'declined');
  assert.equal(asks.length, 1);
});

test('the agreement is for the one app named, and runs out', async () => {
  asks.length = 0;
  const mine = makeThis({ on: false, answer: false });
  track(mine.linking);
  await mine.linking.startedByLinkAll(ST, async () => true);
  const stranger = makeOther(mine.shared, 'rt-markdown-reader', 'RT Markdown Reader');
  await assert.rejects(stranger.server.pairWith('rt-author-desk'), (error) => error.code === 'declined');
  assert.equal(asks.length, 1, 'another app is asked about as usual');
  assert.ok(mine.linking.agreed, 'and its request did not use up the agreement of the other');
  mine.linking.agreed.until = Date.now() - 1; // two minutes later
  const named = makeOther(mine.shared);
  await assert.rejects(named.server.pairWith('rt-author-desk'), (error) => error.code === 'declined');
  assert.equal(asks.length, 2, 'and after the time it is asked about too');
});

test('started with the argument and App Link off, and the answer is Not now: it stays off, nothing listens, nothing is agreed', async () => {
  const mine = makeThis({ on: false });
  track(mine.linking);
  assert.equal(await mine.linking.startedByLinkAll(ST, async () => false), 'declined');
  assert.equal(mine.settings.values.appLink, false);
  assert.equal(mine.linking.server, null);
  assert.equal(mine.linking.agreed, null);
  assert.deepEqual(await makeOther(mine.shared).server.found(), [], 'nothing is listening, so there is nothing to find');
  assert.deepEqual(mine.linking.status().linked, []);
});

test('started with the argument and App Link already on: the person is not asked, because the other app\'s own request is the question', async () => {
  const never = async () => assert.fail('the person should not be asked');
  const on = makeThis({ on: true });
  track(on.linking);
  await on.linking.apply();
  assert.equal(await on.linking.startedByLinkAll(ST, never), 'on');
  assert.equal(on.linking.agreed, null, 'and nothing is agreed beforehand');
});

test('started without the argument: nothing is asked and nothing is turned on', async () => {
  const never = async () => assert.fail('the person should not be asked');
  const off = makeThis({ on: false });
  track(off.linking);
  assert.equal(await off.linking.startedByLinkAll(linkAllFrom(['electron', '.']), never), 'none');
  assert.equal(await off.linking.startedByLinkAll(undefined, never), 'none');
  assert.equal(off.settings.values.appLink, false);
  assert.equal(off.linking.server, null);
});

test('started with an id that is not one of the suite\'s: the question names no app, and a yes turns App Link on but agrees to nobody', async () => {
  asks.length = 0;
  const mine = makeThis({ on: false, answer: false });
  track(mine.linking);
  const questions = [];
  const asked = linkAllFrom(['--link-all=some-other-thing']);
  assert.equal(await mine.linking.startedByLinkAll(asked, async (who) => { questions.push(who); return true; }), 'turned-on');
  assert.deepEqual(questions, [{ id: '', name: '' }], 'the id was not used for anything, and no name came from the argument');
  assert.equal(mine.linking.agreed, null);
  await assert.rejects(makeOther(mine.shared).server.pairWith('rt-author-desk'), (error) => error.code === 'declined');
  assert.equal(asks.length, 1, 'every app is still asked about, as usual');
});
