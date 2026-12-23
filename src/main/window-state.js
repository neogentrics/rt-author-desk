'use strict';
// Where the window was and whether it filled the screen, so it comes back the same way: after closing, and after a restore
// from backup, which restarts the app. Kept in its own small file beside the settings. If the screen it was on has gone,
// the window opens as it would the first time.
const fs = require('node:fs');
const path = require('node:path');

const FILE = 'window.json';
const USUAL = { width: 1200, height: 800 };

function readWindowState(userData) {
  try {
    const { x, y, width, height, maximized } = JSON.parse(fs.readFileSync(path.join(userData, FILE), 'utf8'));
    if (![x, y, width, height].every(Number.isInteger)) return null;
    return { bounds: { x, y, width, height }, maximized: maximized === true };
  } catch {
    return null;
  }
}

// Enough of the title bar has to be on a screen to take hold of it.
const onScreen = ({ x, y, width }, displays) => displays.some(({ workArea: a }) =>
  Math.min(x + width, a.x + a.width) - Math.max(x, a.x) >= 100 && y >= a.y - 10 && y <= a.y + a.height - 40);

function windowPlace(userData, displays) {
  const state = readWindowState(userData);
  if (!state || !onScreen(state.bounds, displays)) return { bounds: { ...USUAL }, maximized: state?.maximized ?? false };
  return state;
}

const centred = ({ width, height }, area) => {
  const w = Math.min(width, area.width);
  const h = Math.min(height, area.height);
  return { x: area.x + Math.round((area.width - w) / 2), y: area.y + Math.round((area.height - h) / 2), width: w, height: h };
};

function saveWindowState(userData, window, screen) {
  try {
    const maximized = window.isMaximized();
    let bounds = window.getNormalBounds();
    if (maximized) {
      // A window filling the second screen can still remember a size from the first. It has to come back on the second.
      const on = screen.getDisplayMatching(window.getBounds());
      if (screen.getDisplayMatching(bounds).id !== on.id) bounds = centred(bounds, on.workArea);
    }
    fs.writeFileSync(path.join(userData, FILE), `${JSON.stringify({ ...bounds, maximized })}\n`);
  } catch {
    // Not being able to remember it only means the window opens as usual next time.
  }
}

module.exports = { FILE, readWindowState, saveWindowState, windowPlace };
