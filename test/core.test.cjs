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
  assert.equal(lock.tag, 'v0.5.1');
  assert.match(lock.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(Object.keys(lock.pieces), ['link-all'], 'only the piece this app takes');
  assert.deepEqual(Object.keys(lock.pieces['link-all'].files), ['link-all.js']);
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
  fs.writeFileSync(path.join(repo, 'modules.json'), JSON.stringify({ 'link-all': { files: ['link-all.js'] } }));
  fs.writeFileSync(path.join(repo, 'link-all', 'link-all.js'), 'one\n');
  fs.writeFileSync(path.join(repo, 'link-all', 'not-listed.js'), 'stays behind\n');
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'first');
  git('tag', 'v1.0.0');
  fs.mkdirSync(path.join(app, 'src/main'), { recursive: true });
  fs.writeFileSync(path.join(app, 'src/main', 'keep.js'), 'x');
  fs.writeFileSync(path.join(app, 'package.json'), '{}');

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
