'use strict';
// The look of the app on the suite's shared themes: every pair of colours the app draws, measured on every theme in themes.json, and the
// settings that say which theme is in use, with the names saved by 1.2.1 and before moved to today's.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Settings } = require('../src/main/settings');
const { blend, contrast } = require('../src/shared/brand');
const { DEFAULT_SETTINGS, LIMITS, SURFACES, THEME_LIST, THEME_NAMES, UI_FONTS, cleanSettings, migrateSettings, shownTheme, themeNamed } = require('../src/shared/themes');
const { LIST, leastFor, pageTokens, panelStops, panelTokensOf } = require('./helpers/theme-css.cjs');

const renderer = path.join(__dirname, '..', 'src', 'renderer');
const css = fs.readFileSync(path.join(renderer, 'style.css'), 'utf8');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-test-'));

// The status colours are the app's own and live in style.css, so that is where they are read.
function cssColors(selector) {
  const at = css.indexOf(`${selector} {`);
  assert.ok(at >= 0, `style.css has no ${selector}`);
  return Object.fromEntries([...css.slice(at, css.indexOf('}', at)).matchAll(/--([a-z-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
}
const baseAlerts = Object.fromEntries([...css.matchAll(/^  (--check: #[^\n]+)$/gm)][0][1].split(';').map((d) => /--([a-z-]+): (#[0-9a-f]{6})/.exec(d)).filter(Boolean).map((m) => [m[1], m[2]]));

// How style.css mixes its own colours from the theme's. A test below checks it still does.
const mixes = (t) => ({ surface: blend(t.page, t.text, 0.03), field: blend(t.page, t.text, 0.07), line: blend(t.page, t.text, 0.66) });

test('the app mixes its cards, fields and field borders the way these tests work them out', () => {
  assert.match(css, /--surface: color-mix\(in srgb, var\(--page\) 97%, var\(--text\)\);/);
  assert.match(css, /--field: color-mix\(in srgb, var\(--page\) 93%, var\(--text\)\);/);
  assert.match(css, /--field-line: color-mix\(in srgb, var\(--text\) 66%, var\(--page\)\);/);
});

test('every theme in the list has its colours in the shared stylesheet', () => {
  assert.equal(THEME_LIST.themes.length, 28); // 14 families, each light and dark
  for (const theme of LIST.themes) assert.ok(pageTokens(theme.id).page, theme.id);
});

for (const theme of LIST.themes) {
  test(`${theme.id}: every text colour the app draws can be read, on the page, the cards, the fields and the panels`, () => {
    const t = pageTokens(theme.id);
    const panel = panelTokensOf(theme.id);
    const { surface, field } = mixes(t);
    const least = leastFor(theme);
    const pairs = [];
    for (const [where, ground] of [['the page', t.page], ['a card', surface], ['a field or table heading', field]]) {
      pairs.push([`text on ${where}`, t.text, ground, least], [`quiet text on ${where}`, t['text-soft'], ground, least]);
    }
    for (const [where, ground] of [['the page', t.page], ['a card', surface]]) pairs.push([`a link on ${where}`, t.link, ground, least]);
    pairs.push(
      ['headings on the page', t.heading, t.page, least],
      ['a main button', t['on-accent'], t.accent, least],
      ['the look that is chosen', t.text, t['accent-soft'], 4.5],
      ['a message at the foot of the window', t.page, t.text, 4.5],
      ['the screen you are on, in the sidebar', panel['on-accent'], panel.accent, 4.5],
      ['a count on the screen you are on', panel.text, panel.page, 4.5],
    );
    for (const stop of panelStops(theme.id)) {
      pairs.push([`panel text on ${stop}`, panel.text, stop, 4.5], [`the app's name in the sidebar on ${stop}`, panel.heading, stop, 4.5]);
    }
    for (const [label, ink, ground, floor] of pairs) {
      const ratio = contrast(ink, ground);
      assert.ok(ratio >= floor, `${theme.id}, ${label}: ${ratio.toFixed(2)} is under ${floor}`);
    }
  });

  test(`${theme.id}: the mark for a needed field can be read on a card`, () => {
    const t = pageTokens(theme.id);
    const alerts = theme.flat ? { problem: t.accent } : theme.tone === 'dark' ? cssColors(':root[data-tone="dark"]') : baseAlerts;
    const ratio = contrast(alerts.problem, mixes(t).surface);
    assert.ok(ratio >= 4.5, `${theme.id}: ${ratio.toFixed(2)}`);
  });
}

// A square with a problem in the store grid. Its tint alone differs too little from an ordinary square on many themes, so it has a ring, and
// the ring is what has to stand out: 3 to 1, as WCAG asks of a mark that is not text.
test('a problem square has a ring, drawn in the problem colour', () => {
  assert.match(css, /td\.cell\.has-problem \{[^}]*outline: 3px solid var\(--problem\); outline-offset: -3px;/);
});

for (const theme of LIST.themes) {
  test(`${theme.id}: the ring on a problem square stands out from the squares beside it, with the usual colours and the colour-safe ones`, () => {
    const t = pageTokens(theme.id);
    const { surface, field } = mixes(t);
    const dark = theme.tone === 'dark';
    // As style.css chooses them: a flat theme keeps to its own colours, and colour-safe colours go by the tone, a flat theme included.
    const usual = theme.flat ? { problem: t.accent, 'problem-bg': t.page } : dark ? cssColors(':root[data-tone="dark"]') : baseAlerts;
    const safe = cssColors(dark ? ':root[data-colors="safe"][data-tone="dark"]' : ':root[data-colors="safe"]');
    for (const [mode, c] of [['the usual colours', usual], ['colour-safe colours', safe]]) {
      for (const [where, ground] of [['an ordinary square', surface], ['the page', t.page], ['a heading square', field], ['its own tint', c['problem-bg']]]) {
        const ratio = contrast(c.problem, ground);
        assert.ok(ratio >= 3, `${theme.id}, ${mode}, against ${where}: ${ratio.toFixed(2)}`);
      }
    }
  });
}

test('good news, a check and a problem can be read in every mode', () => {
  const sets = {
    light: baseAlerts,
    dark: cssColors(':root[data-tone="dark"]'),
    'colour-safe light': cssColors(':root[data-colors="safe"]'),
    'colour-safe dark': cssColors(':root[data-colors="safe"][data-tone="dark"]'),
  };
  for (const [mode, c] of Object.entries(sets)) {
    for (const name of ['good', 'check', 'problem']) {
      const ratio = contrast(c[name], c[`${name}-bg`]);
      assert.ok(ratio >= 4.5, `${mode}, ${name}: ${ratio.toFixed(2)}`);
    }
  }
});

function hue(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
test('colour-safe colours are blue, orange and purple, never red and green', () => {
  for (const selector of [':root[data-colors="safe"]', ':root[data-colors="safe"][data-tone="dark"]']) {
    const c = cssColors(selector);
    assert.ok(hue(c.good) > 190 && hue(c.good) < 250, `good is blue (${hue(c.good).toFixed(0)}°)`);
    assert.ok(hue(c.problem) > 10 && hue(c.problem) < 35, `problem is orange (${hue(c.problem).toFixed(0)}°)`);
    assert.ok(hue(c.check) > 290 && hue(c.check) < 335, `check is purple (${hue(c.check).toFixed(0)}°)`);
  }
});

test('settings survive anything in the file, and anything the window sends', () => {
  assert.deepEqual(cleanSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(cleanSettings({ theme: 'nope', surface: 'chrome', uiFont: 'constructor', textSize: 900, colorSafe: 1 }), DEFAULT_SETTINGS);
  assert.deepEqual(cleanSettings({ theme: '__proto__', surface: '__proto__', uiFont: '__proto__' }), DEFAULT_SETTINGS);
  assert.equal(cleanSettings({ theme: 'plum' }).theme, 'plum');
  assert.equal(cleanSettings({ theme: 'system' }).themeMode, 'auto');
  for (const surface of Object.keys(SURFACES)) assert.equal(cleanSettings({ surface }).surface, surface);
  assert.equal(cleanSettings({ colorSafe: true }).colorSafe, true);
  assert.equal(cleanSettings({ textSize: '17' }).textSize, 17);
  assert.equal(cleanSettings({ textSize: LIMITS.textSize[1] + 1 }).textSize, DEFAULT_SETTINGS.textSize);
  assert.ok(UI_FONTS.inter && UI_FONTS.atkinson);
});

// ---- Names saved by 1.2.1 and before -----------------------------------------------------------------------------------------

// Every theme 1.2.1 could save, and what it is now.
const OLD = {
  system: 'light', light: 'light', dark: 'dark', sepia: 'sepia', mist: 'mist', slate: 'slate', forest: 'forest', dusk: 'plum', blue: 'blue', red: 'red',
  yellow: 'yellow', contrast: 'contrast', plum: 'plum', blueOrange: 'blue-orange', evergreen: 'forest', aero: 'mist',
};
const from121 = (theme, glass = false) => ({ theme, glass, colorSafe: false, uiFont: 'inter', textSize: 15, brand: { accent: '', panel: '', background: '' }, welcomed: true });
const fileWith = (saved) => {
  const root = temp();
  fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify(saved));
  return root;
};
const onDisk = (root) => JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8'));

test('every theme 1.2.1 could save opens as the theme that looks as it did, and keeps Glass as it was', () => {
  assert.equal(Object.keys(OLD).length, 16);
  for (const [old, now] of Object.entries(OLD)) {
    for (const glass of [false, true]) {
      const settings = new Settings(fileWith(from121(old, glass)));
      assert.equal(settings.values.theme, now, old);
      assert.equal(settings.values.surface, glass || old === 'aero' ? 'glass' : 'solid', `${old} with glass ${glass}`);
      assert.equal(settings.values.welcomed, true, 'the other settings are kept');
      assert.ok(themeNamed(now), `${now} is in the list`);
      assert.equal(settings.values.themeMode, old === 'system' ? 'auto' : themeNamed(now).tone, `${old} keeps its light or dark`);
    }
  }
});

test('the new names are saved at once, so they are moved one time only', () => {
  const root = fileWith(from121('aero'));
  new Settings(root);
  assert.deepEqual([onDisk(root).theme, onDisk(root).surface, onDisk(root).themeNames, 'glass' in onDisk(root)], ['mist', 'glass', THEME_NAMES, false]);
});

test('someone who turns Glass off under Aero keeps it off, however often the app starts', () => {
  const root = fileWith(from121('aero'));
  new Settings(root).save({ surface: 'solid' });
  assert.equal(new Settings(root).values.surface, 'solid');
  assert.equal(new Settings(root).values.theme, 'mist');
});

test('a theme this version no longer has gives the colour that replaced it, and says so once', () => {
  for (const [saved, now, said] of [['dusk', 'plum', /The theme Dusk is now Plum\./], ['aero', 'mist', /The theme Aero is now Storm\./], ['evergreen', 'forest', /The theme Evergreen is now Forest\./]]) {
    const root = fileWith({ theme: saved, themeNames: THEME_NAMES, welcomed: true });
    const settings = new Settings(root);
    assert.equal(settings.values.theme, now);
    assert.match(settings.takeNotice(), said);
    assert.equal(settings.takeNotice(), '', 'handed over once');
    assert.equal(new Settings(root).takeNotice(), '', 'and not at the next start');
  }
  assert.equal(new Settings(fileWith({ theme: 'sepia', themeNames: THEME_NAMES })).takeNotice(), '');
});

test('light, dark and auto: a theme chosen by itself keeps its own, and auto shows the family\'s light or dark one', () => {
  const settings = new Settings(temp());
  assert.deepEqual([settings.values.theme, settings.values.themeMode], ['light', 'auto']);
  settings.save({ theme: 'sepia' });
  assert.equal(settings.values.themeMode, 'light');
  settings.save({ themeMode: 'auto' });
  assert.equal(shownTheme(settings.values, false, THEME_LIST), 'sepia');
  assert.equal(shownTheme(settings.values, true, THEME_LIST), 'parchment-dark');
  settings.save({ theme: 'forest', themeMode: 'auto' });
  assert.deepEqual([settings.values.theme, settings.values.themeMode], ['forest', 'auto']);
  assert.equal(shownTheme(settings.values, false, THEME_LIST), 'forest-light');
  settings.save({ themeMode: 'sideways' });
  assert.equal(settings.values.themeMode, 'auto', 'a bad value changes nothing');
  settings.save({ theme: 'system' });
  assert.deepEqual([settings.values.theme, settings.values.themeMode], ['forest', 'auto']);
});

test('a new installation has nothing to move and writes nothing until something changes', () => {
  const root = temp();
  assert.deepEqual(new Settings(root).values, DEFAULT_SETTINGS);
  assert.equal(fs.existsSync(path.join(root, 'settings.json')), false);
  assert.deepEqual(migrateSettings({}), {});
  for (const nonsense of [null, 5, 'x', []]) assert.equal(migrateSettings(nonsense), nonsense);
});

test('a name the list does not know falls back to the usual one on auto, and an older name the list knows is always understood', () => {
  const unknown = new Settings(fileWith(from121('a-theme-that-never-was'))).values;
  assert.deepEqual([unknown.theme, unknown.themeMode], ['light', 'auto']);
  assert.equal(cleanSettings({ theme: 'blueOrange' }).theme, 'blue-orange');
  assert.equal(cleanSettings({ theme: 'colorblind-cyan-magenta' }).theme, 'colour-blind-cyan-magenta');
});

test('settings are kept in a file beside the library, and a damaged file just means the usual look', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-test-'));
  fs.writeFileSync(path.join(root, 'settings.json'), 'not json');
  const settings = new Settings(root);
  assert.deepEqual(settings.values, DEFAULT_SETTINGS);
  settings.save({ theme: 'sepia', textSize: 18, colorSafe: true, surface: 'metallic' });
  assert.deepEqual(new Settings(root).values, { ...DEFAULT_SETTINGS, theme: 'sepia', themeMode: 'light', textSize: 18, colorSafe: true, surface: 'metallic' });
  settings.save({ theme: 'nope', textSize: 'huge' });
  assert.equal(new Settings(root).values.theme, 'sepia', 'a bad value changes nothing');
  assert.equal(new Settings(root).values.textSize, 18, 'and so does the next one');
  settings.save({ theme: 'system', textSize: DEFAULT_SETTINGS.textSize });
  assert.equal(new Settings(root).values.themeMode, 'auto', 'but going back to following the system is allowed');
  settings.save({ theme: 'sepia', unknownSetting: 1, __proto__: { theme: 'dark' } });
  assert.deepEqual(Object.keys(new Settings(root).values).sort(), Object.keys(DEFAULT_SETTINGS).sort(), 'nothing else gets in');
  settings.save(null);
  assert.equal(new Settings(root).values.theme, 'sepia');
});

test('every file the page loads is in the build, fonts included', () => {
  const html = fs.readFileSync(path.join(renderer, 'index.html'), 'utf8');
  const files = [...html.matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map((m) => m[1]).filter((f) => !f.startsWith('http'));
  assert.ok(files.includes('fonts.css') && files.includes('../shared/themes.js') && files.includes('look.js') && files.includes('prefs.js'));
  files.push('shared/theme/brand.js', 'shared/theme/themes.json'); // loaded by a script and by the main process
  const fonts = [...fs.readFileSync(path.join(renderer, 'fonts.css'), 'utf8').matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]);
  assert.equal(fonts.length, 6);
  for (const file of [...files, ...fonts]) assert.ok(fs.existsSync(path.join(renderer, file)), `${file} is missing`);
  assert.match(html, /font-src 'self'/, 'the policy lets the app load its own fonts');
  assert.ok(!/style="/.test(html), 'no inline styles, which the policy would block');
});

test('the window can change how things look, but not where backups go', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-test-'));
  const settings = new Settings(root);
  settings.save({ backupFolder: '/chosen/in/the/dialog', backupEvery: 'day' });
  settings.saveFromWindow({ theme: 'plum', backupFolder: '/somewhere/else', backupEvery: 'hour', backupKeep: 7, welcomed: true });
  assert.deepEqual([settings.values.theme, settings.values.backupFolder, settings.values.backupEvery, settings.values.backupKeep, settings.values.welcomed],
    ['plum', '/chosen/in/the/dialog', 'hour', 7, true]);
  assert.doesNotThrow(() => settings.saveFromWindow(null));
  assert.equal(cleanSettings({ backupEvery: 'fortnightly', backupKeep: 0, backupFolder: 5 }).backupEvery, 'off');
  assert.equal(cleanSettings({ backupKeep: 0 }).backupKeep, DEFAULT_SETTINGS.backupKeep);
  assert.equal(cleanSettings({ backupFolder: 'x'.repeat(2000) }).backupFolder, '');
});
