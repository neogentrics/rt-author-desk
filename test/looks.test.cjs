'use strict';
// The words on the app's own screens, over every theme in the list and each of the three looks, measured as they are really painted. A checker
// can't judge text over a gradient, so this does it the suite's way (recon-theme's test/looks/looks.e2e.cjs, copied and pointed at this app):
// it hides the text, takes a picture of the window, and tests each part's real text colour against the worst pixel behind its words, 4.5 to 1
// for text and 3 to 1 for icons and large text. The themes added since the suite's first release are held to 4.7 and 3.2, as the suite asks,
// because fonts and layout move words onto different shading on another computer.
// It needs a display and an installed Electron, so it runs when asked: npm run test:looks (on Linux without a screen, under xvfb-run -a).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('./e2e/driver.cjs');
const { LIST } = require('./helpers/theme-css.cjs');

const enabled = process.env.RTAD_LOOKS === '1' || process.env.npm_lifecycle_event === 'test:looks';
const SURFACES = ['solid', 'metallic', 'glass', 'crystal'];
// The buttons the suite's buttons.css styles in this app: the toolbar's (.tb-btn, with .tb-primary the main one) and a dialog's main button (.big-btn).
// Each has to stand out from the surface it sits on, 3 to 1 (WCAG 1.4.11), in every theme and every look, Solid included.
const BUTTONS = '.tb-btn:not(:disabled), .big-btn';
// LOOKS_THEMES=cyber,slate measures just those.
const ONLY = process.env.LOOKS_THEMES ? process.env.LOOKS_THEMES.split(',') : null;
const marginFor = (theme) => (theme.since === '0.1.0' ? 0 : 0.2);

// What is measured on each screen. A group that matches nothing fails the test: it would be looking at nothing.
const SCREENS = {
  desk: {
    'toolbar buttons': '.toolbar .tb-btn', 'the app\'s name in the sidebar': '.side .brand', 'screens in the sidebar': '.side a', 'marks in the sidebar': '.side .tally, .side .count',
    'headings': 'main h1, main h2', 'words in the cards': 'main .card p', 'quiet words': 'main .lead, main .action, main .note', 'chips': 'main .chip', 'links': 'main .card a', 'buttons': 'main button',
  },
  book: { 'table headings': 'main th', 'squares of the store grid': 'main td .price, main td.cell.gap, main td .chip', 'headings': 'main h1, main h2', 'buttons': 'main button' },
  // The pop-up scrolls once when the window is short, so it is measured at the top (the themes) and scrolled down (the looks and the links).
  popup: { 'pop-up labels': '#theme-pop .label, #theme-pop .pop-label', 'the themes': '#theme-pop .seg-themes button' },
  'popup lower': { 'pop-up labels': '#theme-pop label, #theme-pop .label', 'the themes': '#theme-pop .seg-themes button', 'the three looks': '#theme-pop .seg:not(.seg-themes) button', 'pop-up links': '#theme-pop button.link' },
  // Preferences is a window with a section at a time, so each section is measured as it shows, with the list of sections and the window's own heading beside it.
  // Appearance is longer than the window now (the themes are one list), so it is measured at the top and scrolled down.
  preferences: { 'the window heading': 'dialog .prefs-head h2', 'the list of sections': 'dialog .prefs-nav [role=tab]', 'section headings': 'dialog h3, dialog h4, dialog .pop-label', 'dialog labels': 'dialog label, dialog .label', 'the themes': 'dialog .seg-themes button', 'dialog buttons': 'dialog button:not([role=tab]):not(.seg-btn)', 'the sample of colours': 'dialog .prefs-sample .chip, dialog .prefs-sample a' },
  'preferences lower': { 'the list of sections': 'dialog .prefs-nav [role=tab]', 'section headings': 'dialog h3, dialog h4, dialog .pop-label', 'dialog labels': 'dialog label, dialog .label', 'dialog help': 'dialog .help', 'dialog lists': 'dialog select', 'dialog buttons': 'dialog button:not([role=tab]):not(.seg-btn)' },
  'preferences backups': { 'the list of sections': 'dialog .prefs-nav [role=tab]', 'section headings': 'dialog h3, dialog h4', 'dialog labels': 'dialog label', 'dialog help': 'dialog .help', 'dialog lists': 'dialog select', 'dialog buttons': 'dialog button:not([role=tab])' },
  'preferences updates': { 'the list of sections': 'dialog .prefs-nav [role=tab]', 'section headings': 'dialog h3', 'dialog labels': 'dialog label', 'dialog help': 'dialog .help', 'dialog buttons': 'dialog button:not([role=tab])' },
  'preferences applink': { 'the list of sections': 'dialog .prefs-nav [role=tab]', 'section headings': 'dialog h3, dialog h4', 'dialog labels': 'dialog label', 'dialog help': 'dialog .help', 'linked apps': 'dialog #pref-linked li', 'dialog buttons': 'dialog button:not([role=tab])' },
  goto: { 'the matches': '.palette .pi-label', 'where each one is': '.palette .pi-detail', 'the help line': '.palette .palette-hint' },
};

// Runs in the page. Marks every part to be measured that can be seen where the window is now, and says how many of each there are.
const TAG = `(groups) => {
  document.querySelectorAll('[data-m]').forEach((e) => e.removeAttribute('data-m'));
  const counts = {};
  let n = 0;
  for (const [name, selector] of Object.entries(groups)) {
    counts[name] = 0;
    for (const el of document.querySelectorAll(selector)) {
      const r = el.getBoundingClientRect();
      if (el.disabled || r.width < 6 || r.height < 6 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      // Not scrolled out of sight inside a box that scrolls: that part isn't painted, and a measurement would land on what is behind.
      let clipped = false;
      for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        if (getComputedStyle(a).overflowY === 'visible') continue;
        const ar = a.getBoundingClientRect();
        const top = ar.top + a.clientTop, left = ar.left + a.clientLeft;
        if (r.top < top - 0.5 || r.bottom > top + a.clientHeight + 0.5 || r.left < left - 0.5 || r.right > left + a.clientWidth + 0.5) { clipped = true; break; }
      }
      if (clipped) continue;
      // Not even partly under something else (the bar at the top, a pop-up): what would be measured there is the thing on top. So the middle
      // of each edge is asked about as well as the middle.
      const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
      const covered = [[cx, cy], [cx, r.top + 2], [cx, r.bottom - 2], [r.left + 3, cy], [r.right - 3, cy]].some(([x, y]) => {
        const at = document.elementFromPoint(x, y);
        return at && !el.contains(at) && !at.contains(el);
      });
      if (!el.closest('[inert]') && covered) continue;
      el.setAttribute('data-m', name + '|' + (n += 1));
      counts[name] += 1;
    }
  }
  return counts;
}`;
// Hides the words and the icons, so what is left under them is the surface itself. The page's policy allows a stylesheet made by script.
const HIDE = `() => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; } svg, svg * { stroke: transparent !important; fill: transparent !important; } ::placeholder { color: transparent !important; }');
  window.hidingSheet = sheet;
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));
}`;
const JUDGE = `async (shot, margin, buttons) => {
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== window.hidingSheet);
  const bytes = Uint8Array.from(atob(shot), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0);
  const scale = bitmap.width / innerWidth;
  const probe = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const rgba = (color) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = color; probe.fillRect(0, 0, 1, 1); const d = probe.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const failures = [];
  const judged = {};
  let stoodOut = 0;
  for (const el of document.querySelectorAll('[data-m]')) {
    const name = el.getAttribute('data-m').split('|')[0];
    const cs = getComputedStyle(el);
    const field = el.matches('select, input');
    const icon = !field && !el.textContent.trim() && el.querySelector('svg');
    const fg = rgba(icon ? getComputedStyle(icon).stroke : cs.color);
    let alpha = fg[3];
    for (let e = el; e; e = e.parentElement) alpha *= Number(getComputedStyle(e).opacity);
    const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
    const need = (icon || size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5) + margin;
    // Where the words (or the icon) are: the boxes of their text, not the whole control, which can have a rim.
    const boxes = [];
    if (icon || field) boxes.push(el.getBoundingClientRect());
    else {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        // Words inside a part with a colour of its own (a link or a chip in a sentence) are that part's, and are measured as it.
        if (!node.textContent.trim() || node.parentElement.closest('select, option') || getComputedStyle(node.parentElement).color !== cs.color) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        boxes.push(...range.getClientRects());
      }
      if (!boxes.length) continue;
    }
    const r = el.getBoundingClientRect();
    const radius = Math.max(...['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].map((c) => parseFloat(cs['border' + c + 'Radius']) || 0));
    const inset = icon || field ? 3 + 0.3 * Math.min(radius, Math.min(r.width, r.height) / 2) : 0;
    let worst = Infinity, behind = null;
    for (const box of boxes) {
      const x = Math.max(0, Math.round((box.left + inset) * scale)), y = Math.max(0, Math.round((box.top + inset) * scale));
      const w = Math.max(1, Math.round((box.width - 2 * inset) * scale)), h = Math.max(1, Math.round((box.height - 2 * inset) * scale));
      const px = g.getImageData(x, y, w, h).data;
      for (let i = 0; i < px.length; i += 4 * Math.max(1, Math.floor(px.length / 4 / 600))) {
        const ground = [px[i], px[i + 1], px[i + 2]];
        const c = ratio([0, 1, 2].map((k) => alpha * fg[k] + (1 - alpha) * ground[k]), ground);
        if (c < worst) { worst = c; behind = ground; }
      }
    }
    judged[name] = (judged[name] || 0) + 1;
    // A button stands out: its middle against the surface just above it, 3 to 1. A ring round it (its outline) counts too.
    if (el.matches(buttons) && r.top >= 4) {
      const point = (x, y) => [...g.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data.slice(0, 3)];
      const inside = point(r.left + r.width / 2, r.top + r.height / 2), above = point(r.left + r.width / 2, r.top - 4);
      let apart = ratio(inside, above);
      if (cs.outlineStyle !== 'none') {
        const ring = rgba(cs.outlineColor);
        apart = Math.max(apart, ratio([0, 1, 2].map((k) => ring[3] * ring[k] + (1 - ring[3]) * above[k]), above));
      }
      stoodOut += 1;
      if (apart < 3) failures.push(name + ' "' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24) + '" does not stand out: ' + apart.toFixed(2) + ' to 1 (button rgb(' + inside + '), behind it rgb(' + above + '))');
    }
    if (worst < need) failures.push(name + ' "' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24) + '" ' + worst.toFixed(2) + ' to 1, needs ' + need.toFixed(1) + ' (text ' + cs.color + ' on rgb(' + behind + '))');
  }
  return { failures, judged, stoodOut };
}`;

// A problem square in the store grid, as painted: the pixels of its ring against an ordinary square beside it, which has to be 3 to 1. Its
// tint alone never reaches 1.4, so this fails if the ring is gone.
const RING = `async (shot) => {
  const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (c) => c.charCodeAt(0))], { type: 'image/png' }));
  const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0);
  const scale = bitmap.width / innerWidth;
  const pixel = (x, y) => [...g.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data].slice(0, 3);
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const seen = (td) => { const r = td.getBoundingClientRect(); const at = document.elementFromPoint(r.left + 6, r.bottom - 6); return r.right < innerWidth && r.bottom < innerHeight && r.top >= 0 && at && td.contains(at); };
  const squares = [...document.querySelectorAll('main td.cell')].filter(seen);
  const failures = [];
  let measured = 0;
  for (const bad of squares.filter((td) => td.classList.contains('has-problem'))) {
    const beside = squares.find((td) => !td.classList.contains('has-problem') && td.parentElement === bad.parentElement);
    if (!beside) continue;
    const b = bad.getBoundingClientRect(), o = beside.getBoundingClientRect();
    const ring = pixel(b.left + 2, b.top + b.height / 2);
    const plain = pixel(o.left + 6, o.bottom - 6);
    measured += 1;
    if (ratio(ring, plain) < 3) failures.push('problem square ' + measured + ': its edge rgb(' + ring + ') is ' + ratio(ring, plain).toFixed(2) + ' to 1 against the square beside it rgb(' + plain + ')');
  }
  return { measured, failures };
}`;

async function measure(app, groups, margin, buttons = BUTTONS) {
  const counts = await app.run(`(${TAG})(${JSON.stringify(groups)})`);
  await app.run(`(${HIDE})()`);
  const shot = await app.capture();
  const { failures, judged, stoodOut } = await app.run(`(${JUDGE})(${JSON.stringify(shot)}, ${margin}, ${JSON.stringify(buttons)})`);
  return { counts, judged, failures, stoodOut };
}

const settle = (app) => app.run('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => done(true), 60))))');

// How to bring each screen up, and how to put it away.
const OPEN = {
  desk: async (app) => { await app.goTo('#/'); await app.until("document.querySelector('main h1') && document.querySelector('main .card')", 'the Desk'); },
  book: async (app, bookId) => {
    await app.goTo(`#/book/${bookId}`);
    await app.until("document.querySelector('main table')", 'the store grid');
    await app.run("document.querySelector('main table').scrollIntoView({ block: 'center' })"); // the grid is below the window's first view
  },
  popup: async (app) => { await app.click('#theme-button'); await app.until("document.querySelector('#theme-pop:popover-open')", 'the theme pop-up'); },
  'popup lower': async (app) => { await app.click('#theme-button'); await app.until("document.querySelector('#theme-pop:popover-open')", 'the theme pop-up'); await app.run("document.querySelector('#theme-pop').scrollTop = 100000"); },
  preferences: async (app) => { await app.run('void AD.openPreferences()'); await app.until("document.querySelector('dialog#preferences[open] #pref-theme')", 'Preferences'); },
  'preferences lower': async (app) => { await app.run('void AD.openPreferences()'); await app.until("document.querySelector('dialog#preferences[open] #pref-theme')", 'Preferences'); await app.run("document.querySelector('#preferences .prefs-panes').scrollTop = 100000"); },
  'preferences backups': async (app) => { await app.run("void AD.openPreferences('backups')"); await app.until("document.querySelector('dialog#preferences[open] #prefs-pane-backups:not([hidden])')", 'Preferences, Backups'); },
  'preferences updates': async (app) => { await app.run("void AD.openPreferences('updates')"); await app.until("document.querySelector('dialog#preferences[open] #prefs-pane-updates:not([hidden])')", 'Preferences, Updates'); },
  'preferences applink': async (app) => { await app.run("void AD.openPreferences('applink')"); await app.until("document.querySelector('dialog#preferences[open] #prefs-pane-applink:not([hidden])')", 'Preferences, App Link'); },
  goto: async (app) => { await app.run("void AD.openPalette('>the')"); await app.until("document.querySelector('dialog#palette[open] .palette-item .pi-detail')", 'Go to with matches'); },
};
const CLOSE = {
  popup: (app) => app.run("document.querySelector('#theme-pop').hidePopover()"),
  'popup lower': (app) => app.run("document.querySelector('#theme-pop').hidePopover()"),
  preferences: (app) => app.run("document.querySelector('dialog#preferences').close()"),
  'preferences lower': (app) => app.run("document.querySelector('dialog#preferences').close()"),
  'preferences backups': (app) => app.run("document.querySelector('dialog#preferences').close()"),
  'preferences updates': (app) => app.run("document.querySelector('dialog#preferences').close()"),
  'preferences applink': (app) => app.run("document.querySelector('dialog#preferences').close()"),
  goto: (app) => app.run("document.querySelector('dialog#palette').close()"),
};

// Puts the window in a theme and a look, checks that the finish really is on, and measures every screen. Gives back what falls short.
async function everyScreen(app, bookId, theme, surface, brand = { accent: '', panel: '', background: '' }) {
  await app.run(`AD.setLook(${JSON.stringify({ theme: theme.id, surface, brand })}).then(() => true)`);
  await settle(app);
  const shown = await app.run(`({ theme: document.documentElement.dataset.theme, surface: document.documentElement.dataset.surface,
    metallic: getComputedStyle(document.querySelector('.toolbar')).getPropertyValue('--m-sheen-bar').trim() !== '', glass: getComputedStyle(document.querySelector('.toolbar')).getPropertyValue('--g-sheen').trim() !== '',
    crystal: getComputedStyle(document.querySelector('.toolbar')).getPropertyValue('--c-facets').trim() !== '' })`);
  const solid = theme.flat || (surface === 'glass' && Boolean(brand.panel || brand.background));
  const expected = solid ? 'solid' : surface;
  assert.deepEqual([shown.theme, shown.surface], [theme.id, expected]);
  assert.equal(shown.metallic, expected === 'metallic', `${theme.id}: the Metallic finish is on only when it is the look`);
  assert.equal(shown.glass, expected === 'glass', `${theme.id}: the Glass finish is on only when it is the look`);
  assert.equal(shown.crystal, expected === 'crystal', `${theme.id}: the Crystal finish is on only when it is the look`);
  const bad = [];
  let buttonsMeasured = 0;
  for (const [screen, groups] of Object.entries(SCREENS)) {
    await OPEN[screen](app, bookId);
    await settle(app);
    const { counts, judged, failures, stoodOut } = await measure(app, groups, marginFor(theme), theme.flat ? ':not(*)' : BUTTONS); // High Contrast is left alone by the suite's buttons, as it is by the finishes
    buttonsMeasured += stoodOut;
    // Found is not enough: each group has to have had words or an icon really measured, or the test is looking at nothing.
    for (const name of Object.keys(counts)) assert.ok(judged[name] > 0, `${screen}: nothing was measured for "${name}" (${counts[name]} found)`);
    bad.push(...failures.map((f) => `${theme.id}, ${surface}, ${screen}: ${f}`));
    if (screen === 'book') {
      const ring = await app.run(`(${RING})(${JSON.stringify(await app.capture())})`);
      assert.ok(ring.measured > 0, 'book: no problem square was measured');
      bad.push(...ring.failures.map((f) => `${theme.id}, ${surface}, ${screen}: ${f}`));
    }
    await CLOSE[screen]?.(app);
  }
  // The buttons the suite styles were really looked at (the toolbar's, and a dialog's main button), not just found.
  assert.ok(theme.flat || buttonsMeasured >= 4, `${theme.id}, ${surface}: only ${buttonsMeasured} buttons were checked for standing out`);
  return bad;
}

test('the words on the app\'s screens can be read in every theme in the list, in Solid, Metallic and Glass, and with colours of your own',
  { skip: !enabled && 'run npm run test:looks (or set RTAD_LOOKS=1) to measure the real app', timeout: 15 * 60_000 }, async (t) => {
    let bookId = null;
    const app = await launch({
      seed: async (userData) => {
        const { Library } = require('../src/main/storage/library');
        const library = new Library(path.join(userData, 'library')).open();
        require('../src/main/sample').fillSample(library, '2027-01-10');
        bookId = library.list('books')[0].id;
        library.close();
      },
    });
    try {
      await app.viewport(1180, 860);
      // The finishes are kept off for people who ask their computer for less transparency or more contrast. This computer asks for neither.
      await app.media([{ name: 'prefers-reduced-transparency', value: 'no-preference' }, { name: 'prefers-contrast', value: 'no-preference' }, { name: 'forced-colors', value: 'none' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
      const themes = LIST.themes.filter((theme) => !ONLY || ONLY.includes(theme.id));
      for (const theme of themes) {
        await t.test(theme.id, async () => {
          const bad = [];
          for (const surface of theme.flat ? ['solid'] : SURFACES) bad.push(...await everyScreen(app, bookId, theme, surface));
          assert.deepEqual(bad, [], `words that can't be read well:\n  ${bad.join('\n  ')}`);
        });
      }
      if (!ONLY) {
        // Customize Theme: a pale panel with a dark page behind, and a dark panel with a bright accent, on a light theme and a dark one.
        const own = [{ accent: '#e8590c', panel: '#e6dcc8', background: '#14161c' }, { accent: '#ffd166', panel: '#12355b', background: '' }];
        for (const theme of LIST.themes.filter((item) => ['0.1.0'].includes(item.since) && !item.flat).filter((item, at, all) => at === 0 || at === all.findIndex((x) => x.tone === 'dark'))) {
          await t.test(`your own colours on ${theme.id}`, async () => {
            const bad = [];
            for (const brand of own) for (const surface of SURFACES) bad.push(...await everyScreen(app, bookId, { ...theme, since: '0.1.0' }, surface, brand));
            assert.deepEqual(bad, [], `words that can't be read well:\n  ${bad.join('\n  ')}`);
          });
        }
      }
      assert.deepEqual(app.problems, [], 'the page reported no errors');
    } finally {
      await app.close();
    }
  });

// A look has to reach the whole app, not only the toolbar and the theme panel. For each look, in a light theme and a dark one, every surface listed here is
// painted on the screen that shows it and compared with the same surface in Solid: a surface a look leaves exactly as Solid has it was not reached
// (the method Recon Browser found for this, recon-theme issue 13). `crystalOnly` ones are the chosen row, which only Crystal finishes.
const SURFACE_PARTS = [
  // [name, where it is, a selector, which looks must change it]
  ['the toolbar', 'desk', '.toolbar'], ['the side panel', 'desk', '.side'], ['a card on the Desk', 'desk', 'main .card'],
  ['the box round the store grid', 'book', 'main .tablewrap'], ['a card on a book', 'book', 'main .card'],
  ['the Preferences window', 'preferences', 'dialog.prefs-window[open]'], ['a field in Preferences', 'preferences', 'dialog.prefs-window[open] input, dialog.prefs-window[open] select'],
  ['the theme pop-up', 'popup', '#theme-pop:popover-open'], ['the chosen look in the pop-up', 'popup lower', '#theme-pop:popover-open .seg:not(.seg-themes) button.active'],
  ['Go to', 'goto', 'dialog#palette[open]'],
  ['the chosen section in Preferences', 'preferences', 'dialog.prefs-window[open] [role=tab][aria-selected=true]', 'crystalOnly'],
  ['the chosen place in Go to', 'goto', 'dialog#palette[open] .palette-item[aria-selected=true]', 'crystalOnly'],
  ['the chosen screen in the side panel', 'desk', '.side a[aria-current=page]', 'crystalOnly'],
];
// Left as they are on purpose, so the colour they carry is read the same in every look: the small status labels (live, check, fix), the squares of the
// store grid, and the plain buttons that sit on a card. A test that lists them here stays honest about what a look does not touch.
const SIGNATURE = (selector) => `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const c = getComputedStyle(el); return [c.backgroundImage, c.backdropFilter, c.boxShadow, c.backgroundColor, c.borderTopColor].join(' | '); })()`;

test('each look changes every surface the app has, not only the toolbar and the theme panel', { skip: !enabled && 'run npm run test:looks (or set RTAD_LOOKS=1)', timeout: 10 * 60_000 }, async () => {
  let bookId = null;
  const app = await launch({
    seed: async (userData) => {
      const { Library } = require('../src/main/storage/library');
      const library = new Library(path.join(userData, 'library')).open();
      require('../src/main/sample').fillSample(library, '2027-01-10');
      bookId = library.list('books')[0].id;
      library.close();
    },
  });
  try {
    await app.viewport(1180, 860);
    await app.media([{ name: 'prefers-reduced-transparency', value: 'no-preference' }, { name: 'prefers-contrast', value: 'no-preference' }, { name: 'forced-colors', value: 'none' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
    const unreached = [];
    for (const themeId of ['light', 'dark']) {
      const seen = {};
      for (const surface of SURFACES) {
        await app.run(`AD.setLook(${JSON.stringify({ theme: themeId, surface, brand: { accent: '', panel: '', background: '' } })}).then(() => true)`);
        await settle(app);
        for (const screen of [...new Set(SURFACE_PARTS.map((part) => part[1]))]) {
          await OPEN[screen](app, bookId);
          await settle(app);
          for (const [name, where, selector] of SURFACE_PARTS.filter((part) => part[1] === screen)) {
            const signature = await app.run(SIGNATURE(selector));
            assert.ok(signature, `${name}: not found on its screen (${selector})`);
            (seen[name] ??= {})[surface] = signature;
          }
          await CLOSE[screen]?.(app);
        }
      }
      for (const [name, , , only] of SURFACE_PARTS) {
        for (const surface of only === 'crystalOnly' ? ['crystal'] : ['metallic', 'glass', 'crystal']) {
          if (seen[name][surface] === seen[name].solid) unreached.push(`${themeId}, ${surface}: ${name} looks exactly as it does in Solid`);
        }
      }
    }
    assert.deepEqual(unreached, [], `surfaces a look did not reach:\n  ${unreached.join('\n  ')}`);
    assert.deepEqual(app.problems, [], 'the page reported no errors');
  } finally {
    await app.close();
  }
});
