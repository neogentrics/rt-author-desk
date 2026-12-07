'use strict';
// Runs electron-updater's own GitHub reader against a list of releases, with the settings the app really gives it. 1.0.0 to 1.2.2
// named a channel, so no normal release ever matched, and nothing here noticed.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const { GitHubProvider } = require('electron-updater/out/providers/GitHubProvider');

// Starts the app's updater as an installed Windows copy of `version`, and gives back what it set on electron-updater.
function settingsFor(version) {
  const autoUpdater = { currentVersion: version, fullChangelog: false, on() {} };
  const load = Module._load;
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  const timers = [global.setTimeout, global.setInterval];
  const file = path.join(__dirname, '..', 'src', 'main', 'updater.js');
  Module._load = function stub(request, ...rest) {
    if (request === 'electron') return { app: { isPackaged: true, getVersion: () => version }, net: {} };
    if (request === 'electron-updater') return { autoUpdater };
    return load.call(this, request, ...rest);
  };
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  global.setTimeout = global.setInterval = () => ({ unref() {} });
  try {
    delete require.cache[require.resolve(file)];
    new (require(file).Updater)(() => {}).start();
  } finally {
    Module._load = load;
    Object.defineProperty(process, 'platform', platform);
    [global.setTimeout, global.setInterval] = timers;
    delete require.cache[require.resolve(file)];
  }
  return autoUpdater;
}

// What the installed app would be offered when GitHub holds these releases, newest first.
async function offered(version, tags) {
  const feed = `<?xml version="1.0" encoding="UTF-8"?><feed>${tags.map((tag) => `<entry><link href="https://github.com/neogentrics/rt-author-desk/releases/tag/${tag}"/><title>${tag}</title><content>notes</content></entry>`).join('')}</feed>`;
  const asked = [];
  const executor = {
    async request({ path: at }) {
      asked.push(at);
      if (at.endsWith('.atom')) return feed;
      if (at.endsWith('/releases/latest')) return JSON.stringify({ tag_name: tags.find((tag) => !tag.includes('-')) });
      const found = /\/download\/v([^/]+)\/latest\.yml$/.exec(at);
      assert.ok(found, `only latest.yml is uploaded with a release, but the app asked for ${at}`);
      return `version: ${found[1]}\npath: Setup.exe\nsha512: x\nfiles:\n  - url: Setup.exe\n    sha512: x\n`;
    },
  };
  const publish = require('../package.json').build.publish[0]; // electron-builder writes this into the installed app
  const provider = new GitHubProvider(publish, settingsFor(version), { executor, platform: 'win32', isUseMultipleRangeRequest: false });
  return (await provider.getLatestVersion()).version;
}

test('an installed release is offered the newest release', async () => {
  assert.equal(await offered('1.2.3', ['v1.2.4', 'v1.2.3']), '1.2.4');
  assert.equal(await offered('1.2.3', ['v1.2.3', 'v1.2.2']), '1.2.3');
});

test('an installed release is not offered a test build', async () => {
  assert.equal(await offered('1.2.3', ['v1.3.0-alpha.1', 'v1.2.4', 'v1.2.3']), '1.2.4');
});

test('an installed test build is offered the next test build, and the release after it', async () => {
  assert.equal(await offered('1.3.0-alpha.1', ['v1.3.0-alpha.2', 'v1.2.3']), '1.3.0-alpha.2');
  assert.equal(await offered('1.3.0-alpha.2', ['v1.3.0', 'v1.3.0-alpha.2']), '1.3.0');
});
