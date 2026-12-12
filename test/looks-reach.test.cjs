'use strict';
// The suite's looks (Metallic, Glass, Crystal) finish a part by the name it wears, and a part with another name gets nothing: nothing warns, and the app
// ends up with a toolbar that changes and a page that does not (recon-theme issue 13, found in RT Audio Studio 1.5.0). This is the quick check, with no
// browser: each surface of this app wears the suite's name, nothing paints itself in a way no look can overrule, and the app loads every look file.
// test/looks.test.cjs ('each look changes every surface') is the real one: it measures what is painted, and runs when asked.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const rendererJs = fs.readdirSync(path.join(root, 'src/renderer')).filter((file) => file.endsWith('.js')).map((file) => [file, read(`src/renderer/${file}`)]);

test('a card and the box round a table wear the suite\'s panel name, so every look paints them', () => {
  assert.match(read('src/renderer/dom.js'), /const PANELS = \{ card: 'popover', tablewrap: 'popover' \}/);
});

test('each window and pop-up wears the suite\'s name for it', () => {
  assert.match(read('src/renderer/dom.js'), /h\('dialog', \{ class: wide \? 'shortcuts wide' : 'shortcuts'/, 'the windows made by AD.dialog');
  assert.match(read('src/renderer/prefs.js'), /class: 'prefs-window shortcuts'/, 'Preferences');
  assert.match(read('src/renderer/about.js'), /class: 'about shortcuts'/, 'About');
  assert.match(read('src/renderer/palette.js'), /class: 'palette'/, 'Go to');
  assert.match(read('src/renderer/toolbar.js'), /id: 'theme-pop', class: 'popover theme-pop'/, 'the theme pop-up');
  for (const [file, source] of rendererJs) {
    for (const match of source.matchAll(/h\('dialog', \{([^}]*)\}/g)) assert.match(match[1], /shortcuts|palette/, `${file}: a window made without the suite's name for it: ${match[0].slice(0, 70)}`);
  }
});

test('the chosen row of a list wears row-selected, which Crystal finishes', () => {
  assert.match(read('src/renderer/app.js'), /class: key === section \? 'row-selected'/, 'the side panel');
  assert.match(read('src/renderer/palette.js'), /row-selected/, 'Go to');
  assert.match(read('src/renderer/help.js'), /'on row-selected'/, 'the Help Center list');
  assert.match(read('src/renderer/prefs.js'), /classList\.toggle\('row-selected', on\)/, 'the sections in Preferences');
});

test('nothing paints itself where no look can overrule it: no style attribute, no inline background, border or shadow', () => {
  for (const [file, source] of rendererJs) {
    assert.doesNotMatch(source, /\bstyle: /, `${file}: an inline style attribute`);
    assert.doesNotMatch(source, /\.style\.(background|border|boxShadow|backdropFilter)/, `${file}: an inline background, border or shadow`);
    for (const match of source.matchAll(/\.style\.setProperty\('([^']+)'/g)) assert.match(match[1], /^--/, `${file}: ${match[0]} sets a real property inline`);
  }
  assert.doesNotMatch(read('src/renderer/index.html'), /\sstyle=/, 'index.html has an inline style');
});

test('no rule of the app\'s own paints a surface with the background shorthand under an id, which beats every look', () => {
  const css = read('src/renderer/style.css').replace(/\/\*[^]*?\*\//g, '');
  for (const match of css.matchAll(/(^|\})\s*([^{}@]*#[\w-]+[^{}]*)\{([^}]*)\}/g)) {
    assert.doesNotMatch(match[3], /(^|;)\s*background\s*:/, `an id rule sets background: ${match[2].trim()}`);
  }
});

test('the app loads the suite\'s theme, then its own styles, then all three looks and the buttons', () => {
  const html = read('src/renderer/index.html');
  const order = ['shared/theme/theme.css', 'style.css', 'shared/theme/glass.css', 'shared/theme/metallic.css', 'shared/theme/crystal.css', 'shared/theme/buttons.css'].map((name) => html.indexOf(`href="${name}"`));
  assert.ok(order.every((at) => at >= 0) && order.every((at, i) => i === 0 || at > order[i - 1]), 'in this order');
});
