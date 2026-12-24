'use strict';
// The shared code (recon-core): the copy under src/main/core is exactly what core.lock says, and the script that takes it in only takes a tag. This is
// the same method as the shared themes (test/theme.test.cjs). Nothing here reaches for the other repository: it's private, and CI has no access.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'core.lock'), 'utf8'));
const script = () => import('../scripts/core-sync.mjs');

test('core: the shared code here is exactly what core.lock says, taken in at a tag', async () => {
  const { verifyCore } = await script();
  assert.deepEqual(verifyCore(root), []);
  assert.equal(lock.source, 'neogentrics/recon-core');
  assert.equal(lock.tag, 'v0.10.0');
  assert.match(lock.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(Object.keys(lock.pieces), ['link-all', 'updater', 'system-check', 'close-guard', 'whats-new-notes'], 'only the pieces this app takes');
  assert.deepEqual(Object.keys(lock.pieces['link-all'].files), ['link-all.js']);
  assert.deepEqual(Object.keys(lock.pieces.updater.files), ['safe-logger.js', 'updater.js', 'version.js'], 'the suite\'s updater');
});

test('core: an edited, missing or added file is caught', async () => {
  const { CORE, verifyCore } = await script();
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'core-drift-'));
  fs.cpSync(path.join(root, CORE.into), path.join(copy, CORE.into), { recursive: true });
  for (const f of [CORE.lock, 'package.json']) fs.cpSync(path.join(root, f), path.join(copy, f));
  assert.deepEqual(verifyCore(copy), [], 'the copy starts clean');
  const file = path.join(copy, CORE.into, 'link-all', 'link-all.js');
  const original = fs.readFileSync(file);
  fs.writeFileSync(file, Buffer.concat([original, Buffer.from(' ')])); // one space more
  assert.ok(verifyCore(copy).some((p) => /link-all\.js was changed here: change it in neogentrics\/recon-core/.test(p)));
  fs.rmSync(file);
  assert.ok(verifyCore(copy).some((p) => /link-all\.js is missing/.test(p)));
  fs.writeFileSync(file, original);
  for (const extra of ['link-all/mine.js', '.hidden', 'another/piece.js']) {
    const added = path.join(copy, CORE.into, extra);
    fs.mkdirSync(path.dirname(added), { recursive: true });
    fs.writeFileSync(added, 'x');
    assert.ok(verifyCore(copy).some((p) => p.includes(`${extra} isn’t in core.lock`)), extra);
    fs.rmSync(added);
  }
  assert.deepEqual(verifyCore(copy), []);
  fs.writeFileSync(path.join(copy, CORE.lock), JSON.stringify({ ...lock, hash: '0'.repeat(64) }));
  assert.ok(verifyCore(copy).some((p) => /hash .* doesn’t match/.test(p)));
});

test('core: the script copies a tag and writes the lock, and refuses a branch and a tag that has moved', async () => {
  const { syncCore } = await script();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'core-script-'));
  const repo = path.join(dir, 'recon-core');
  const app = path.join(dir, 'app');
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { stdio: 'pipe' });
  fs.mkdirSync(path.join(repo, 'link-all'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'updater'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'system-check'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'system-check', 'system-check.js'), 'check\n');
  fs.mkdirSync(path.join(repo, 'close-guard'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'close-guard', 'forms.js'), 'forms\n');
  fs.mkdirSync(path.join(repo, 'whats-new-notes'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'whats-new-notes', 'notes.js'), 'notes\n');
  fs.writeFileSync(path.join(repo, 'modules.json'), JSON.stringify({ 'link-all': { files: ['link-all.js'] }, updater: { files: ['updater.js'], dependencies: { 'electron-updater': '^6.8.11' } }, 'system-check': { files: ['system-check.js'] }, 'close-guard': { files: ['forms.js'] }, 'whats-new-notes': { files: ['notes.js'] } }));
  fs.writeFileSync(path.join(repo, 'link-all', 'link-all.js'), 'one\n');
  fs.writeFileSync(path.join(repo, 'updater', 'updater.js'), 'updater\n');
  fs.writeFileSync(path.join(repo, 'link-all', 'not-listed.js'), 'stays behind\n');
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'first');
  git('tag', 'v1.0.0');
  fs.mkdirSync(path.join(app, 'src/main'), { recursive: true });
  fs.writeFileSync(path.join(app, 'src/main', 'keep.js'), 'x');
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ dependencies: { 'electron-updater': '^6.8.11' } }));

  assert.deepEqual(syncCore({ root: app, tag: 'v1.0.0', source: repo }).problems, []);
  assert.deepEqual(fs.readdirSync(path.join(app, 'src/main/core/link-all')), ['link-all.js'], 'only the listed file');
  assert.equal(JSON.parse(fs.readFileSync(path.join(app, 'core.lock'), 'utf8')).source, 'neogentrics/recon-core');
  assert.equal(fs.readFileSync(path.join(app, 'src/main', 'keep.js'), 'utf8'), 'x', 'nothing outside its own folder is touched');
  assert.throws(() => syncCore({ root: app, tag: 'main', source: repo }), /isn’t a tag like/);
  fs.writeFileSync(path.join(repo, 'link-all', 'link-all.js'), 'two\n');
  git('commit', '-q', '-am', 'second');
  git('tag', '-f', 'v1.0.0');
  assert.throws(() => syncCore({ root: app, tag: 'v1.0.0', source: repo }), /has moved/);
});

test('core: the piece is in the build, and the app\'s files are packaged with it', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('src/main/**'), 'src/main/core goes into the installer with the rest of src/main');
  const { WORDS } = require('../src/main/core/link-all/link-all');
  assert.equal(WORDS.question, 'Link all your Recon apps?');
});

// ---- The pieces that run in the page: the update notice (core-page.lock, src/renderer/core) ----
const pageLock = JSON.parse(fs.readFileSync(path.join(root, 'core-page.lock'), 'utf8'));

test('core page: the update notice here is exactly what core-page.lock says, taken in at a tag', async () => {
  const { verifyPage } = await script();
  assert.deepEqual(verifyPage(root), []);
  assert.equal(pageLock.source, 'neogentrics/recon-core');
  assert.equal(pageLock.tag, 'v0.10.0');
  assert.match(pageLock.commit, /^[0-9a-f]{40}$/);
  assert.equal(pageLock.into, 'src/renderer/core');
  assert.deepEqual(Object.keys(pageLock.pieces), ['update-notice', 'whats-new'], 'only the pieces this app takes');
  assert.deepEqual(Object.keys(pageLock.pieces['update-notice'].files), ['update-notice.css', 'update-notice.js']);
});

test('core page: an edited, missing or added file is caught', async () => {
  const { PAGE, verifyPage } = await script();
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'core-page-drift-'));
  fs.cpSync(path.join(root, PAGE.into), path.join(copy, PAGE.into), { recursive: true });
  for (const f of [PAGE.lock, 'package.json']) fs.cpSync(path.join(root, f), path.join(copy, f));
  assert.deepEqual(verifyPage(copy), [], 'the copy starts clean');
  const file = path.join(copy, PAGE.into, 'update-notice', 'update-notice.js');
  const original = fs.readFileSync(file);
  fs.writeFileSync(file, Buffer.concat([original, Buffer.from(' ')])); // one space more
  assert.ok(verifyPage(copy).some((p) => /update-notice\.js was changed here: change it in neogentrics\/recon-core/.test(p)));
  fs.rmSync(file);
  assert.ok(verifyPage(copy).some((p) => /update-notice\.js is missing/.test(p)));
  fs.writeFileSync(file, original);
  const css = path.join(copy, PAGE.into, 'update-notice', 'update-notice.css');
  fs.writeFileSync(css, `${fs.readFileSync(css, 'utf8')}.rt-update-notice { background: red; }`);
  assert.ok(verifyPage(copy).some((p) => /update-notice\.css was changed here/.test(p)), 'the stylesheet is held to the lock as well');
  fs.writeFileSync(css, fs.readFileSync(path.join(root, PAGE.into, 'update-notice', 'update-notice.css')));
  const added = path.join(copy, PAGE.into, 'update-notice', 'mine.js');
  fs.writeFileSync(added, 'x');
  assert.ok(verifyPage(copy).some((p) => p.includes('mine.js isn’t in core-page.lock')));
  fs.rmSync(added);
  assert.deepEqual(verifyPage(copy), []);
});

test('core page: the script takes a tag into the page\'s folder with its own lock, and leaves the program\'s pieces alone', async () => {
  const { syncPage } = await script();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'core-page-script-'));
  const repo = path.join(dir, 'recon-core');
  const app = path.join(dir, 'app');
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { stdio: 'pipe' });
  fs.mkdirSync(path.join(repo, 'update-notice'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'whats-new'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'whats-new', 'whats-new.js'), 'new\n');
  fs.writeFileSync(path.join(repo, 'modules.json'), JSON.stringify({ 'update-notice': { files: ['update-notice.js', 'update-notice.css'] }, 'whats-new': { files: ['whats-new.js'] } }));
  fs.writeFileSync(path.join(repo, 'update-notice', 'update-notice.js'), 'one\n');
  fs.writeFileSync(path.join(repo, 'update-notice', 'update-notice.css'), 'a {}\n');
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'first');
  git('tag', 'v1.0.0');
  fs.mkdirSync(path.join(app, 'src/main/core'), { recursive: true });
  fs.writeFileSync(path.join(app, 'src/main/core', 'keep.js'), 'x');
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ dependencies: { 'electron-updater': '^6.8.11' } }));
  assert.deepEqual(syncPage({ root: app, tag: 'v1.0.0', source: repo }).problems, []);
  assert.deepEqual(fs.readdirSync(path.join(app, 'src/renderer/core/update-notice')).sort(), ['update-notice.css', 'update-notice.js']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(app, 'core-page.lock'), 'utf8')).tag, 'v1.0.0');
  assert.equal(fs.existsSync(path.join(app, 'core.lock')), false, 'the program\'s lock is not written');
  assert.equal(fs.readFileSync(path.join(app, 'src/main/core', 'keep.js'), 'utf8'), 'x');
  assert.throws(() => syncPage({ root: app, tag: 'main', source: repo }), /isn’t a tag like/);
  fs.writeFileSync(path.join(repo, 'update-notice', 'update-notice.js'), 'two\n');
  git('commit', '-q', '-am', 'second');
  git('tag', '-f', 'v1.0.0');
  assert.throws(() => syncPage({ root: app, tag: 'v1.0.0', source: repo }), /has moved/);
});

test('core page: the window loads the card after the shared theme, takes its one `module` and removes it, and the card is in the build', () => {
  const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
  const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
  assert.ok(sheets.indexOf('core/update-notice/update-notice.css') > sheets.indexOf('shared/theme/theme.css'), 'its stylesheet comes after the theme that gives it its colours');
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  const at = (name) => scripts.indexOf(name);
  assert.ok(at('notice-shim.js') >= 0 && at('notice-shim.js') + 1 === at('core/update-notice/update-notice.js') && at('core/update-notice/update-notice.js') + 1 === at('update-card.js'), 'the shim, the card and this app\'s side of it, one after another');
  assert.ok(at('update-card.js') < at('tour.js') && at('update-card.js') < at('app.js'), 'before anything that tells it what the updater says');
  assert.match(fs.readFileSync(path.join(root, 'src/renderer/update-card.js'), 'utf8'), /delete window\.module/, 'no later script sees a `module`');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('src/renderer/**'), 'src/renderer/core goes into the installer with the rest of src/renderer');
  for (const name of ['update-notice.js', 'update-notice.css']) assert.ok(fs.existsSync(path.join(root, 'src/renderer/core/update-notice', name)), name);
});
