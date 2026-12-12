'use strict';
// How an app finds out that another app's Link all has just started it. Link all starts an app with no arguments, so there is nothing to tell it
// who did, and an app whose App Link is off isn't listening, so it can't be asked to link. Before Link all starts an app it leaves a small file
// for it, `link-all/<that app's id>.json` in the App Link folder:
//
//   { "from": "rt-story-tracker" }
//
// The app reads it when it starts (and when it is started again while it is open), deletes it, and, if App Link is off, asks the person once:
// "Turn on App Link and link with <app>?". Reading a file listens to nothing. It is written whether or not anyone is there, and it is only ever
// a reason to ask: any program running as this person could write one, so the app takes only the id (never a name or anything else from the
// file), only one of the suite's own, only a file that is small and just made, and it is the person's click on the question that does anything.
const fs = require('node:fs');
const path = require('node:path');
const { SUITE_APPS } = require('../shared/suite-apps');

const FOLDER = 'link-all';
const MAX_BYTES = 1024;
const FRESH_MS = 2 * 60 * 1000; // a marker older than this is left over from something else
const validId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id);

const fileFor = (shared, id) => path.join(shared, FOLDER, `${id}.json`);

// What Link all in another app does just before it starts `id`.
function writeMarker(shared, { to, from }) {
  if (!validId(to) || !validId(from)) return false;
  fs.mkdirSync(path.join(shared, FOLDER), { recursive: true });
  fs.writeFileSync(fileFor(shared, to), `${JSON.stringify({ from })}\n`);
  return true;
}

// The app that started this one by Link all, as { id, name } with the name from the suite's own list, or null. The file is deleted either way.
function takeMarker(shared, { id, now = Date.now() }) {
  const file = fileFor(shared, id);
  let info = null;
  try {
    const stat = fs.lstatSync(file);
    if (stat.isFile() && stat.size <= MAX_BYTES && now - stat.mtimeMs <= FRESH_MS && stat.mtimeMs - now < 60000) info = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    info = null;
  }
  try { fs.rmSync(file, { force: true }); } catch { /* nothing to take away, or not allowed to: the question is still only a question */ }
  const from = validId(info?.from) ? info.from : '';
  const app = SUITE_APPS.find((item) => item.id === from);
  return app && app.id !== id ? { id: app.id, name: app.name } : null;
}

module.exports = { FOLDER, FRESH_MS, takeMarker, writeMarker };
