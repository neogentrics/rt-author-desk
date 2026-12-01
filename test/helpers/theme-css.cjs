'use strict';
// Reads the suite's theme.css the way the page would use it, so the tests measure the app's colour pairs on every theme in themes.json. A
// theme a later release adds is measured with nothing to change here.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const themeFile = (name) => fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'shared', 'theme', name), 'utf8');
const css = themeFile('theme.css').replace(/\/\*[\s\S]*?\*\//g, '');
const LIST = JSON.parse(themeFile('themes.json'));

function block(selector) {
  const start = css.indexOf(`\n${selector} {`);
  return start < 0 ? null : css.slice(start, css.indexOf('}', start));
}
const declared = (text) => Object.fromEntries([...(text ?? '').matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

/** What a theme gives the page: the shared defaults with the theme's own on top. */
function pageTokens(id) {
  const own = block(`:root[data-theme="${id}"]`);
  if (!own) throw new Error(`theme.css has no block for ${id}`);
  return { ...declared(block(':root')), ...declared(own) };
}
/** What it gives the toolbar and the sidebar, which have colours of their own. */
const panelTokensOf = (id) => ({ ...pageTokens(id), ...declared(block(`:root[data-theme="${id}"] :is(.toolbar, .tabstrip, .sidebar)`)) });

/** Every colour the toolbar and the sidebar run through. A theme with no gradients is one colour, its chrome. */
function panelStops(id) {
  const tokens = declared(block(`:root[data-theme="${id}"]`));
  const stops = ['toolbar-fill', 'sidebar-fill'].flatMap((name) => (tokens[name] ?? '').match(/#[0-9a-f]{6}\b/gi) ?? []);
  return stops.length ? stops : [panelTokensOf(id).page];
}

/** The least a pair of text colours may measure: the suite asks 4.7 of the themes added since its first release, and 4.5 of the first ten. */
const leastFor = (theme) => (theme.since === '0.1.0' ? 4.5 : 4.7);

module.exports = { LIST, leastFor, pageTokens, panelStops, panelTokensOf, themeFile };
