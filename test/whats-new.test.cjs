'use strict';
// The version whose What's new was shown is the app's own record: the window can't set it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { Settings } = require('../src/main/settings');

test('the seen version is kept by the app, is checked, and a first run is told from an update', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rtad-new-'));
  const settings = new Settings(root);
  assert.equal(settings.fresh, true);
  assert.equal(settings.save({ seenVersion: '1.6.0' }).seenVersion, '1.6.0');
  assert.equal(settings.saveFromWindow({ seenVersion: '9.9.9' }).seenVersion, '1.6.0');
  assert.equal(settings.save({ seenVersion: 'later' }).seenVersion, '1.6.0');
  assert.equal(new Settings(root).fresh, false);
  fs.rmSync(root, { recursive: true, force: true });
});
