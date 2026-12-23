'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { saveWindowState, windowPlace } = require('../src/main/window-state');

const left = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const right = { id: 2, workArea: { x: 1920, y: 0, width: 2560, height: 1400 } };
const screen = { getDisplayMatching: (b) => (b.x + b.width / 2 >= 1920 ? right : left) };
const windowAt = ({ normal, now = normal, maximized = false }) => ({ isMaximized: () => maximized, getNormalBounds: () => normal, getBounds: () => now });
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rtad-window-'));

test('the window comes back where and how it was', () => {
  const dir = folder();
  const bounds = { x: 2000, y: 100, width: 1400, height: 900 };
  saveWindowState(dir, windowAt({ normal: bounds, maximized: true }), screen);
  assert.deepEqual(windowPlace(dir, [left, right]), { bounds, maximized: true });
});

test('a window filling the second screen comes back on it, even with a size remembered from the first', () => {
  const dir = folder();
  saveWindowState(dir, windowAt({ normal: { x: 100, y: 100, width: 1200, height: 800 }, now: right.workArea, maximized: true }), screen);
  const place = windowPlace(dir, [left, right]);
  assert.equal(screen.getDisplayMatching(place.bounds).id, 2);
  assert.equal(place.maximized, true);
});

test('a screen that has gone, or a damaged file, gives the usual window', () => {
  const dir = folder();
  assert.deepEqual(windowPlace(dir, [left]), { bounds: { width: 1200, height: 800 }, maximized: false });
  saveWindowState(dir, windowAt({ normal: { x: 3000, y: 100, width: 1200, height: 800 } }), screen);
  assert.deepEqual(windowPlace(dir, [left]), { bounds: { width: 1200, height: 800 }, maximized: false });
  fs.writeFileSync(path.join(dir, 'window.json'), '{ "x": "here" }');
  assert.deepEqual(windowPlace(dir, [left]), { bounds: { width: 1200, height: 800 }, maximized: false });
});
