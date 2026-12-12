'use strict';
// How an app is told that another app's Link all started it: one argument, `--link-all=<the asking app's id>` (or `--link-all <id>`).
// It is the only argument this app takes from another app, and it is only ever a reason to ask the person a question: App Link stays off, and nothing
// listens, until their own click on it. Any program can start this app with the argument, so only the id is taken, and only if it is one of the
// suite's own (the name shown comes from the suite's list, never from the argument). Anything else is a question about "another app".
const { SUITE_APPS } = require('../shared/suite-apps');

const OWN_ID = 'rt-author-desk';
const FLAG = /^--link-all(?:=(.*))?$/;
const suiteApp = (id) => SUITE_APPS.find((app) => app.id === id && id !== OWN_ID) ?? null;

// `asked` is whether the argument was given at all; `id` and `name` are the asking app's, or empty when it wasn't named or isn't one of the suite's.
function linkAllFrom(argv) {
  const args = (Array.isArray(argv) ? argv : []).map(String);
  for (let at = 0; at < args.length; at += 1) {
    const match = FLAG.exec(args[at]);
    if (!match) continue;
    const given = match[1] !== undefined ? match[1] : args[at + 1]; // `--link-all=id`, or `--link-all id`
    const app = typeof given === 'string' ? suiteApp(given) : null;
    return { asked: true, id: app?.id ?? '', name: app?.name ?? '' };
  }
  return { asked: false, id: '', name: '' };
}

module.exports = { linkAllFrom };
