'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Settings } = require('../src/main/settings');
const { blend, cleanBrand, contrast, hasBrand, mergeBrand, pageAccent, pageCss, solidSurface } = require('../src/shared/brand');
const { DEFAULT_SETTINGS, cleanSettings } = require('../src/shared/themes');
const { LIST, pageTokens } = require('./helpers/theme-css.cjs');

const suite = () => import('../src/renderer/shared/theme/brand.js');
const OPEN = LIST.themes.filter((theme) => !theme.flat);

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-test-'));

// The same colours every time: the extremes, the greys where black and white are equally poor, and a few hundred more. The swatches people
// pick from are the suite's, added in the tests that need them.
function colours() {
  let seed = 20261122;
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const hex = (n) => `#${Math.floor(n).toString(16).padStart(6, '0')}`;
  const greys = [0x00, 0x33, 0x55, 0x66, 0x70, 0x77, 0x7b, 0x80, 0x88, 0x99, 0xaa, 0xcc, 0xee, 0xff].map((v) => hex(v * 0x010101));
  const named = ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff', '#ffa500', '#800080'];
  return [...new Set([...greys, ...named, ...Array.from({ length: 300 }, () => hex(random() * 0x1000000))])];
}
const COLOURS = colours();


const behindOf = (t) => (t['glass-desk'] ?? '').match(/#[0-9a-f]{6}\b/gi) ?? [];

test('your accent can always be read on the page, the cards, the fields and frosted glass, in every theme in the list, and as words on a button', async () => {
  const { ACCENTS } = await suite();
  let changed = 0;
  let kept = 0;
  for (const theme of OPEN) {
    const t = pageTokens(theme.id);
    const behind = behindOf(t);
    for (const c of [...ACCENTS, ...COLOURS]) {
      const found = pageAccent(c, { page: t.page, text: t.text, behind });
      const grounds = [['the page', t.page], ['a card', blend(t.page, t.text, 0.03)], ['a field', blend(t.page, t.text, 0.07)],
        ...(theme.tone === 'dark' ? [['a Metallic band', blend(t.page, t.text, 0.12)]] : []),
        ...[...behind, c].map((color) => [`glass over ${color}`, blend(color, t.page, 0.86)])];
      for (const [label, ground] of grounds) {
        assert.ok(contrast(found.accent, ground) >= 4.5, `${theme.id}, ${c} as ${found.accent} on ${label}: ${contrast(found.accent, ground).toFixed(2)}`);
      }
      assert.ok(contrast(found.onAccent, found.accent) >= 4.5, `${theme.id}, ${c}: words on a button`);
      assert.equal(found.link, found.accent);
      if (found.accent === c) kept += 1; else changed += 1;
    }
  }
  assert.ok(kept > 0 && changed > 0, `some colours are fine as they are (${kept}) and some are changed (${changed})`);
});

test('a colour that already reads is not touched, and one that does not is', () => {
  const light = { page: '#ffffff', text: '#1d2330' };
  const night = { page: '#171a21', text: '#dfe3ea' };
  assert.equal(pageAccent('#3b5bdb', light).accent, '#3b5bdb');
  assert.equal(pageAccent('#ffe08a', night).accent, '#ffe08a');
  assert.notEqual(pageAccent('#ffff00', light).accent, '#ffff00', 'yellow on white is changed');
  assert.notEqual(pageAccent('#000080', night).accent, '#000080', 'navy on a dark page is changed');
});

test('nothing is made from a missing colour, and what is made is one rule of checked colours that leaves a flat theme alone', () => {
  const light = { page: '#ffffff', text: '#1d2330' };
  for (const bad of ['', 'red', '#fff', '#123456; color: red', 'url(x)', null, 5]) assert.equal(pageAccent(bad, light), null, String(bad));
  assert.equal(pageAccent('#3b5bdb', { page: '', text: '#000000' }), null, 'a page whose colour cannot be read');
  assert.equal(pageCss(null), '');
  assert.match(pageCss(pageAccent('#ABCDEF', light)), /^:root\[data-theme\]\[data-flat="false"\] \{ --accent: #[0-9a-f]{6}; --link: #[0-9a-f]{6}; --on-accent: #(000000|ffffff); \}$/);
});

test('the suite\'s colour code knows every theme in the list, so your colours reach each one\'s toolbar and sidebar', async () => {
  const { THEME_PANELS, panelAccent, ACCENTS } = await suite();
  for (const theme of OPEN) {
    assert.ok(THEME_PANELS[theme.id], `${theme.id} is in the suite's table of panel colours`);
    for (const accent of ACCENTS) {
      const found = panelAccent(accent, THEME_PANELS[theme.id]);
      for (const stop of THEME_PANELS[theme.id]) assert.ok(contrast(found.accent, stop) >= 4.5, `${theme.id}, ${accent} on ${stop}`);
    }
  }
});

test('a panel colour of your own keeps the words on it readable, from its top to its bottom', async () => {
  const { PANELS, panelTokens } = await suite();
  for (const c of [...PANELS, ...COLOURS]) {
    const t = panelTokens(c, '');
    for (const stop of [c, t['tabstrip-fill']]) {
      for (const name of ['text', 'heading']) assert.ok(contrast(t[name], stop) >= 4.5, `${c}: ${name} ${t[name]} on ${stop}: ${contrast(t[name], stop).toFixed(2)}`);
    }
    assert.ok(contrast(t['on-accent'], t.accent) >= 4.5, `${c}: the screen you are on`);
  }
});

test('what the suite makes of your colours is plain CSS that fetches nothing, and uses a colour only if it is one', async () => {
  const { appCss } = await suite();
  const made = appCss({ accent: '#e8590c', panel: '#14432f', background: '#123a2c' });
  assert.ok(made.includes('--accent-fill: #e8590c') && made.includes('#14432f') && made.includes('#123a2c'));
  assert.doesNotMatch(made, /url\(|@import|expression\(|</i);
  assert.equal(appCss({ accent: 'red', panel: 'url(x)', background: '#abc; }' }), '', 'nonsense makes nothing');
  assert.equal(appCss({}), '');
});

test('frosted glass is turned off while your own panel or background colour is used, but not for an accent, and never for High Contrast', () => {
  const [open, flatOne] = [{ flat: false }, { flat: true }];
  assert.equal(solidSurface(open, { panel: '#12355b' }), true);
  assert.equal(solidSurface(open, { background: '#12355b' }), true);
  assert.equal(solidSurface(open, { accent: '#12355b' }), false);
  assert.equal(solidSurface(open, {}), false);
  assert.equal(solidSurface(flatOne, { panel: '#12355b' }), false);
});

test('the colours are part of the settings: nothing by default, one at a time, bad ones ignored, and kept in the file', () => {
  assert.deepEqual(DEFAULT_SETTINGS.brand, { accent: '', panel: '', background: '' });
  assert.deepEqual(cleanSettings({ brand: { accent: '#ABCDEF', panel: 'red' } }).brand, { accent: '#abcdef', panel: '', background: '' });
  assert.deepEqual(cleanSettings({ brand: 'nonsense' }).brand, DEFAULT_SETTINGS.brand);
  const root = temp();
  const settings = new Settings(root);
  settings.save({ brand: { accent: '#3b5bdb' } });
  settings.save({ brand: { panel: '#12355b' } });
  settings.save({ brand: 5 });
  settings.save({ brand: { accent: 'zzz', background: '<script>' } });
  assert.deepEqual(settings.values.brand, { accent: '#3b5bdb', panel: '#12355b', background: '' }, 'one at a time, and nonsense changes nothing');
  assert.deepEqual(new Settings(root).values.brand, { accent: '#3b5bdb', panel: '#12355b', background: '' }, 'kept in the file');
  settings.saveFromWindow({ brand: { accent: '' } });
  assert.deepEqual(settings.values.brand, { accent: '', panel: '#12355b', background: '' }, 'the window can change them');
  settings.save({ brand: { accent: '', panel: '', background: '' }, theme: 'sepia' });
  assert.deepEqual(settings.values.brand, DEFAULT_SETTINGS.brand, 'and take them all off at once');
  assert.equal(settings.values.theme, 'sepia');
});
