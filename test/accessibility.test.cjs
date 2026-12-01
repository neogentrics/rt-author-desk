'use strict';
// Accessibility that can be checked without a window: the colours of everything that is not text (a field's border, the ring around what has
// the focus), the rules for Windows high contrast, motion, and how the colour-safe colours look with colour blindness. The checks that need
// the real page (names, the order of the keyboard, the high-contrast mode itself) are in the real-app tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { blend, contrast } = require('../src/shared/brand');
const { LIST, pageTokens, panelStops, panelTokensOf } = require('./helpers/theme-css.cjs');

const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'style.css'), 'utf8');

// The block of a media query, found by counting braces.
function block(opening) {
  const at = css.indexOf(opening);
  assert.ok(at >= 0, `${opening} is in the stylesheet`);
  let depth = 0;
  for (let i = css.indexOf('{', at); i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(css.indexOf('{', at) + 1, i);
    }
  }
  return assert.fail(`${opening} is never closed`);
}

for (const { id } of LIST.themes) {
  test(`${id}: a field's border can be seen on the page, a card and a heading, which is how you know where to type`, () => {
    const t = pageTokens(id);
    // style.css: --field-line is the text mixed into the page, 66 percent of it.
    const line = blend(t.page, t.text, 0.66);
    for (const [where, ground] of [['the page', t.page], ['a card', blend(t.page, t.text, 0.03)], ['a field', blend(t.page, t.text, 0.07)]]) {
      assert.ok(contrast(line, ground) >= 3, `${id}: a border on ${where} is ${contrast(line, ground).toFixed(2)} to 1, and WCAG asks for 3`);
    }
  });

  test(`${id}: the ring around what has the focus can be seen where it is drawn: on the page, on the panels and on a bar`, () => {
    const t = pageTokens(id);
    const panel = panelTokensOf(id);
    for (const ground of [t.page, blend(t.page, t.text, 0.03), blend(t.page, t.text, 0.07)]) assert.ok(contrast(t.accent, ground) >= 3, `${id}: the ring on the page and cards: ${contrast(t.accent, ground).toFixed(2)}`);
    for (const ground of panelStops(id)) assert.ok(contrast(panel.text, ground) >= 3, `${id}: the ring on the toolbar and sidebar: ${contrast(panel.text, ground).toFixed(2)}`);
    assert.ok(contrast(t['on-accent'], t.accent) >= 3, `${id}: the ring on the bars: ${contrast(t['on-accent'], t.accent).toFixed(2)}`);
  });
}

test('the ring is as thick as WCAG asks and is drawn in the right colour where the page colour would hide it', () => {
  assert.match(css, /:focus-visible \{ outline: 3px solid var\(--accent\); outline-offset: 2px; \}/);
  assert.match(css, /\.toolbar :focus-visible \{ outline-color: var\(--text\); \}/, 'on the toolbar, the colour of its words');
  assert.match(css, /\.side :focus-visible \{ outline-color: var\(--text\); \}/, 'on the sidebar, the colour of its words');
  assert.match(css, /\.bar :focus-visible \{ outline-color: var\(--on-accent\); \}/, 'on a bar, the colour of its words');
});

test('a hint inside a field is readable, not the browser\'s pale grey', () => {
  assert.match(css, /input::placeholder, textarea::placeholder \{ color: var\(--text-soft\); opacity: 1; \}/);
});

test('Windows high contrast has rules of its own that use only the system\'s colours, and show what colour alone showed', () => {
  const forced = block('@media (forced-colors: active)');
  for (const part of [':focus-visible', 'a[aria-current="page"]', '.help-nav button.on', '.palette-item[aria-selected="true"]', '.seg-btn[aria-pressed="true"]', '.swatch', '.count', '.toast', '.bar']) {
    assert.ok(forced.includes(part), `${part} has a rule for forced colours`);
  }
  assert.match(forced, /\.swatch[^{]*\{[^}]*forced-color-adjust: none/, 'a swatch keeps its own colour, because the colour is the point');
  assert.match(forced, /:focus-visible \{ outline: 3px solid Highlight; \}/);
  assert.match(forced, /Highlight; color: HighlightText/, 'the current choice is the system\'s highlight');
  // In this mode the system chooses colours. Anything the stylesheet names is either ignored or wrong, so only system colours may be named.
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|var\(--/i.test(forced.replace(/forced-color-adjust/g, '')), 'no colour of our own, and no variable, in the rules for forced colours');
});

test('a request for more contrast makes the faint lines as strong as the quiet text', () => {
  const more = block('@media (prefers-contrast: more)');
  assert.match(more, /--rule-strong: var\(--text-soft\)/);
});

test('nothing moves unless the person has not asked for less motion', () => {
  const motion = block('@media (prefers-reduced-motion: no-preference)');
  const outside = css.replace(motion, '');
  assert.ok(!/\btransition\s*:|\banimation\s*:|@keyframes|\bscroll-behavior\s*:\s*smooth/.test(outside), 'every transition and animation is inside the no-preference rule');
});

// ---- colour blindness: the status colours in colour-safe mode, as the three common kinds of it show them (Reader's matrices, copied) ----
const KINDS = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
const seen = (color, kind) => { const l = color.map(toLinear); return kind.map((row) => fromLinear(Math.min(1, Math.max(0, row[0] * l[0] + row[1] * l[1] + row[2] * l[2])))); };
function lab(color) {
  const [r, g, b] = color.map(toLinear);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const difference = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
const declared = (selector) => Object.fromEntries([...css.slice(css.indexOf(selector)).split('}')[0].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));

// The words of good news, a check and a problem are what is compared (the chips and the dots beside them also say what they mean).
const pairs = [['good', 'check'], ['good', 'problem'], ['check', 'problem']];
const closest = (colours, matrix) => Math.min(...pairs.map(([a, b]) => difference(seen(rgb(colours[a]), matrix), seen(rgb(colours[b]), matrix))));
// The usual colours, as style.css has them, for a light theme and a dark one.
const usual = [...css.matchAll(/--check: (#[0-9a-f]{6}); --check-bg: #[0-9a-f]{6}; --good: (#[0-9a-f]{6}); --good-bg: #[0-9a-f]{6}; --problem: (#[0-9a-f]{6})/g)]
  .map(([, check, good, problem]) => ({ check, good, problem }));
const normal = { light: usual[0], dark: usual[1] };

for (const [mode, selector] of [['light', ':root[data-colors="safe"] {'], ['dark', ':root[data-colors="safe"][data-tone="dark"]']]) {
  test(`colour-safe, ${mode}: good news, a check and a problem stay clearly apart with each common kind of colour blindness, and further apart than the usual colours`, () => {
    const safe = declared(selector);
    for (const [kind, matrix] of Object.entries(KINDS)) {
      const apart = closest(safe, matrix);
      assert.ok(apart >= 10, `${mode}, ${kind}: the closest two are ${apart.toFixed(1)} apart, and 10 is where they start to look alike`);
    }
    // The option has to do what it says: with deuteranopia, the usual amber and red are hard to tell apart, and these are not.
    assert.ok(closest(safe, KINDS.deuteranopia) > closest(normal[mode], KINDS.deuteranopia) * 2, `${mode}: colour-safe is much better than the usual colours with deuteranopia`);
    assert.ok(closest(safe, KINDS.protanopia) > closest(normal[mode], KINDS.protanopia), `${mode}: and better with protanopia`);
  });
}
