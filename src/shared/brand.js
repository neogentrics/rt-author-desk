'use strict';
// Customize Theme: your own accent, panel and background colours, over any theme but High Contrast. The suite's shared brand.js
// (src/renderer/shared/theme/brand.js) writes the CSS for your panels, your background and your filled buttons, and keeps the words on them
// readable. What is kept here is this app's own part: which colours are saved, and your accent as links and marks on the page, changed only as
// much as it takes to be read on the theme in use. So whatever colour is picked, nothing is left unreadable, and tests measure that over
// every theme and a great many colours.
(function defineBrand(root) {
  const HEX = /^#[0-9a-f]{6}$/i;
  const KEYS = ['accent', 'panel', 'background'];
  const WHITE = '#ffffff';
  const BLACK = '#000000';

  /** The custom colours as the app keeps them: each one a #rrggbb in lower case, or empty for the theme's own. Anything else is empty. */
  function cleanBrand(input) {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    return Object.fromEntries(KEYS.map((key) => [key, typeof source[key] === 'string' && HEX.test(source[key]) ? source[key].toLowerCase() : '']));
  }
  /**
   * A change to the custom colours laid over the ones there are. A change names only the colours it changes. A colour that is not a
   * #rrggbb (and not empty, which means the theme's own) is ignored, so a bad request leaves that colour as it was.
   */
  function mergeBrand(current, change) {
    const merged = cleanBrand(current);
    if (!change || typeof change !== 'object' || Array.isArray(change)) return merged;
    for (const key of KEYS) {
      const value = change[key];
      if (value === '' || (typeof value === 'string' && HEX.test(value))) merged[key] = value.toLowerCase();
    }
    return merged;
  }
  const hasBrand = (brand) => KEYS.some((key) => HEX.test(brand?.[key] || ''));

  // ---- colour maths ----
  const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const toHex = (values) => `#${values.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  /** `share` of the way from a to b. */
  const blend = (a, b, share) => {
    const to = channels(b);
    return toHex(channels(a).map((v, at) => v + (to[at] - v) * share));
  };
  const luminance = (hex) => {
    const [r, g, b] = channels(hex).map((v) => v / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  };
  /** How well a colour reads on the worst of several. */
  const worst = (color, stops) => Math.min(...stops.map((stop) => contrast(color, stop)));
  /** Black or white, whichever reads better. One of them always reaches 4.5. */
  const inkFor = (stops) => (worst(WHITE, stops) >= worst(BLACK, stops) ? WHITE : BLACK);
  /** The colour itself if it reads on all of these, otherwise as little of the ink as it takes. */
  const readable = (color, stops, ink) => {
    for (let step = 0; step < 20; step += 1) {
      const mixed = blend(color, ink, step / 20);
      if (worst(mixed, stops) >= 4.5) return mixed;
    }
    return ink;
  };

  // On a dark page, Metallic paints bands across a dialog or a pop-up that are lighter than the page. This is the strongest, as the page
  // mixed toward its text: on a Mac a link was measured on one equal to about 8.5 percent, and this leaves room beyond that. On a light page
  // its shading is slight, and the fields' 7 percent already covers it.
  const METALLIC_BAND = 0.12;
  /**
   * Everywhere your accent is read on the page: the page itself, the cards and fields that sit a little off it toward the text, Metallic's
   * bands, and, under Glass, the page where one of `behind` (the colours frosted behind it, your accent among them) shows through.
   */
  const pageGrounds = ({ page, text, behind = [] }, accent) => [page, blend(page, text, 0.03), blend(page, text, 0.07),
    ...(luminance(text) > luminance(page) ? [blend(page, text, METALLIC_BAND)] : []),
    ...[...behind, accent].filter((color) => HEX.test(color)).map((color) => blend(color, page, 0.86))];

  /** Your accent as links, marks and rings on the theme's page, with the words that go on it. `colors` are the theme's page and text. */
  function pageAccent(input, colors) {
    const { accent } = cleanBrand({ accent: input });
    if (!accent || !HEX.test(colors?.page || '') || !HEX.test(colors?.text || '')) return null;
    const color = readable(accent, pageGrounds(colors, accent), colors.text);
    return { accent: color, link: color, onAccent: inkFor([color]) };
  }

  /** The same as CSS for the page. The panels have accents of their own, from the suite's brand.js. */
  const pageCss = (found) => (found ? `:root[data-theme][data-flat="false"] { --accent: ${found.accent}; --link: ${found.link}; --on-accent: ${found.onAccent}; }` : '');

  /** Frosted panels would take on whatever is behind them, which could leave their text unreadable over a colour that was chosen. */
  const solidSurface = (theme, input) => {
    const brand = cleanBrand(input);
    return !theme?.flat && Boolean(brand.panel || brand.background);
  };

  const brandApi = { KEYS, blend, cleanBrand, contrast, hasBrand, inkFor, mergeBrand, pageAccent, pageCss, pageGrounds, solidSurface };
  // The main process and the tests load this as a module, and the window loads it as a plain script.
  if (typeof module !== 'undefined' && module.exports) module.exports = brandApi;
  else root.ADBrand = brandApi;
})(typeof window !== 'undefined' ? window : globalThis);
