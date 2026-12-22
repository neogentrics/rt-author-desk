'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The updater is the suite's (src/main/core/updater, taken in from recon-core and checked by core.test.cjs). Its own tests are in recon-core; here
// are the rules this app depends on, and what is this app's own: src/main/updater.js.
const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'updater.js'), 'utf8');
const { compareVersions } = require('../src/main/core/updater/version');
const { canSelfUpdate } = require('../src/main/core/updater/updater');
const { safeLogger } = require('../src/main/core/updater/safe-logger');
const newer = (a, b) => compareVersions(a, b) > 0;

test('a newer test build is a newer version', () => {
  assert.ok(newer('1.0.0-alpha.1', '1.0.0-alpha.0'));
  assert.ok(newer('1.0.0-alpha.10', '1.0.0-alpha.9'), 'numbers are numbers, not text');
  assert.ok(newer('v1.0.0-alpha.2', '1.0.0-alpha.1'), 'a leading v is ignored');
  assert.ok(!newer('1.0.0-alpha.0', '1.0.0-alpha.1'));
  assert.equal(compareVersions('1.0.0-alpha.1', '1.0.0-alpha.1'), 0);
});

test('a release beats its own test builds, and a later number beats an earlier one', () => {
  assert.ok(newer('1.0.0', '1.0.0-alpha.5'));
  assert.ok(newer('1.0.0-beta.1', '1.0.0-alpha.9'));
  assert.ok(!newer('1.0.0-alpha.1', '1.0.0'));
  assert.ok(newer('1.0.1', '1.0.0'));
  assert.ok(newer('1.10.0', '1.9.0'));
  assert.ok(newer('2.0.0-alpha.1', '1.99.99'));
  assert.ok(newer('1.0.0-alpha.1.1', '1.0.0-alpha.1'), 'more parts win when the rest is equal');
});

test('the app names no channel, and asks for the same update file a release workflow uploads', () => {
  // What it is offered is tried in updater-releases.test.cjs.
  assert.ok(!/autoUpdater\.channel\s*=/.test(source), 'a named channel hides every release');
  const pkg = require('../package.json');
  assert.deepEqual(pkg.build.publish.map((p) => [p.provider, p.owner, p.repo, p.channel]), [['github', 'neogentrics', 'rt-author-desk', 'latest']]);
  assert.ok(pkg.dependencies['electron-updater']);
  const release = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'release.yml'), 'utf8');
  assert.match(release, /release\/latest\.yml/);
  assert.match(release, /release\/latest-linux\.yml/);
  assert.match(release, /prerelease: \$\{\{ contains\(steps\.tag\.outputs\.name, '-'\) \}\}/);
});

test('nothing in the environment or the command line can change where an installed app looks for updates', () => {
  assert.ok(!/RTAD_UPDATE_FEED|testFeed|setFeedURL/.test(source), 'no way to name another server');
  assert.ok(!/process\.argv|commandLine/.test(source), 'and none on the command line');
  assert.match(source, /const OWNER = 'neogentrics';\nconst REPO = 'rt-author-desk';/, 'the one place that names the releases');
  const core = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'core', 'updater', 'updater.js'), 'utf8');
  assert.ok(!/setFeedURL|process\.argv|commandLine/.test(core), 'and the suite\'s updater has none either');
  assert.match(core, /https:\/\/api\.github\.com\/repos\/\$\{this\.owner\}\/\$\{this\.repo\}\/releases/, 'it asks GitHub about the one project it was given');
  const [publish, ...others] = require('../package.json').build.publish;
  assert.deepEqual([publish.provider, publish.owner, publish.repo, publish.channel, others.length], ['github', 'neogentrics', 'rt-author-desk', 'latest', 0], 'and the updater\'s own settings name this project alone');
});

test('the test hooks that are read from the environment are ignored by an installed copy', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8');
  assert.match(main, /!app\.isPackaged && process\.env\.RTAD_INSTALLED_LAUNCH/, 'the launch path the tests name');
  assert.match(main, /!app\.isPackaged && process\.env\.RTAD_TEST_FILES/, 'the files the tests name');
  assert.match(main, /sharedFolder\(\{ home: app\.getPath\('home'\), packaged: app\.isPackaged \}\)/, 'the folder the tests name');
});

// The Windows portable build can't replace itself, so it is sent to the download page like the Mac app and the .deb.
test('only the installed Windows app and the Linux AppImage update themselves', () => {
  assert.equal(canSelfUpdate({ platform: 'win32', env: {} }), true);
  assert.equal(canSelfUpdate({ platform: 'win32', env: { PORTABLE_EXECUTABLE_DIR: 'C:/Users/me/Downloads' } }), false, 'the portable build goes to the download page');
  assert.equal(canSelfUpdate({ platform: 'linux', env: { APPIMAGE: '/home/me/RT.AppImage' } }), true);
  assert.equal(canSelfUpdate({ platform: 'linux', env: {} }), false, 'the .deb goes to the download page');
  assert.equal(canSelfUpdate({ platform: 'darwin', env: {} }), false);
});

test('the updater logs through a logger that survives a closed console', () => {
  const closed = () => { throw new Error('closed'); };
  const logger = safeLogger({ info: closed, warn: closed, error: closed, debug: closed });
  for (const level of ['info', 'warn', 'error', 'debug']) assert.doesNotThrow(() => logger[level]('a line'), level);
});
