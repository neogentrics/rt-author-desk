'use strict';
// Puts a theme on the page. The themes are the suite's shared ones: their colours are in shared/theme/theme.css, picked by data-theme on the
// root element, with the Metallic and Glass looks picked by data-surface. The font and text size come from the settings. Your own colours from
// Customize Theme go in a stylesheet made here: the page's policy allows that, and writing a style into the page's HTML it does not, which
// nothing here does.
(() => {
  const { UI_FONTS, shownTheme } = window.ADThemes;
  const { hasBrand, pageAccent, pageCss, solidSurface } = window.ADBrand;
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  let current = null;
  let list = { groups: [], themes: [] };
  let suite = null; // the suite's brand.js, which writes the CSS for your own colours
  let picker = null; // the suite's picker.js, and the fonts a person added (fonts-user.js): loaded with the list
  let userFonts = null;

  const own = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, own];

  // The list of themes and the suite's colour code, fetched once before anything is drawn.
  AD.loadThemes = async () => {
    const [themes, shared, pickerModule, userModule] = await Promise.all([window.desk.themes(), import('./shared/theme/brand.js'), import('./shared/theme/picker.js'), import('./shared/theme/fonts-user.js')]);
    list = themes;
    AD.themeNotice = themes.notice; // a saved theme this version no longer has, said once
    suite = shared;
    picker = pickerModule;
    // The fonts a person added are kept by the main process (as plain files in this app's own data folder, never uploaded) and loaded before anything is drawn.
    userFonts = userModule.createUserFonts({ storage: {
      list: () => window.desk.fontsList(), read: (id) => window.desk.fontsRead(id),
      write: (meta, bytes) => window.desk.fontsWrite(meta, bytes), remove: (id) => window.desk.fontsRemove(id),
    } });
    try { await userFonts.loadAll(); } catch { /* a font that will not load is only left out: the app opens all the same */ }
  };

  AD.theme = (id) => list.themes.find((theme) => theme.id === id) ?? null;
  AD.themeName = (settings) => shownTheme(settings, dark.matches, list); // the family's light or dark one
  // A colour's own name, without "(light)" or "(dark)".
  AD.colourName = (theme) => list.families?.find((family) => family.id === theme.family)?.label ?? theme.label;
  AD.suiteColors = () => suite;

  // The suite's one picker (v0.7.0): the colours, the look and the typeface, each chosen on its own, drawn from the lists the main process sent. This
  // app's own fonts stay the first typefaces and keep the names they have always been saved under; the suite's come after them (its Inter is left
  // out, since Inter is already one of this app's own). Light, dark or auto is its own choice. `id` is the picker's own (the pop-up and Preferences each have one); `sections` says which of the three to draw. Whatever is
  // picked goes through setLook, which saves it and tells everything that shows it. Returns { node, destroy }.
  AD.lookPicker = (id, sections = ['colours', 'looks', 'fonts']) => {
    const host = AD.h('div', { id, class: 'look-picker' });
    // The toolbar is first drawn before the lists have arrived, and drawn again once they have: until then there is nothing to choose from.
    if (!picker || !current || !list.fonts) return { node: host, update: () => {}, destroy: () => {} };
    const ownFonts = { ...list.fonts, defaults: Object.entries(UI_FONTS).map(([id, item]) => ({ id, label: item.label, stack: item.stack })), families: list.fonts.families.filter((family) => family.id !== 'inter') };
    const choiceOf = (settings) => ({ theme: AD.themeName(settings), mode: settings.themeMode, look: settings.surface, crystal: settings.crystalBlue, font: settings.uiFont });
    const mounted = picker.mountPicker(host, {
      themes: list, looks: list.looks, fonts: ownFonts, userFonts, sections, choice: choiceOf(current),
      text: { fontsHint: 'The typeface for the whole app. The first ones are this app\u2019s own; the others come from the suite.' },
      onChange: (next) => AD.setLook({ theme: next.theme, themeMode: next.mode, surface: next.look, crystalBlue: next.crystal, uiFont: next.font }),
    });
    const follow = (event) => mounted.update(choiceOf(event.detail));
    document.addEventListener('ad:look', follow);
    // `update(settings)` shows settings the picker did not make itself (Preferences has just read them from the main process).
    return { node: host, update: (settings) => mounted.update(choiceOf(settings)), destroy: () => { document.removeEventListener('ad:look', follow); mounted.destroy(); } };
  };

  // The look as it is now, for anything that shows it.
  AD.currentLook = () => current;

  // Changes the look from anywhere (Preferences, the theme button, the menu) and keeps everything that shows it in step: the page, the
  // View menu in the main process, and any window that is open. Resolves to the settings as saved.
  AD.setLook = async (changes) => {
    const settings = await window.desk.saveSettings(changes);
    AD.applyLook(settings);
    document.dispatchEvent(new CustomEvent('ad:look', { detail: settings }));
    return settings;
  };

  // The finish in use. A flat theme (High Contrast) takes none. Frosted panels would take on the colour behind them, so Glass stays solid
  // while your own panel or background colour is in use.
  const surfaceFor = (theme, settings) => {
    if (theme.flat) return 'solid';
    return settings.surface === 'glass' && solidSurface(theme, settings.brand) ? 'solid' : settings.surface;
  };

  // These looks paint the bars their own way (steel, lit tubes, a metal case), over any panel colour.
  const OWN_BARS = { metallic: 'Metallic', neon: 'Neon', retro: 'Retro', holographic: 'Holographic', carbon: 'Carbon fiber' };

  // Why what you chose is not all on the page, or nothing when it is.
  AD.lookNote = (settings) => {
    const theme = AD.theme(AD.themeName(settings));
    if (theme?.flat) return `${AD.colourName(theme)} stays solid, because a finish would only make it harder to read.`;
    if (theme && settings.surface === 'glass' && solidSurface(theme, settings.brand)) return 'Glass stays solid while you use your own panel or background colour, because frosted colour could make the words hard to read.';
    if (settings.brand?.panel && OWN_BARS[settings.surface]) return `${OWN_BARS[settings.surface]} draws the bars its own way, so your panel colour does not show on them. Solid, Matte and Crystal show it.`;
    return '';
  };

  // Your own colours. The suite's code does the panels, the background and the filled buttons. Your accent on the page itself is worked out
  // against this theme's own page, read from the stylesheet, so it can be read whatever you chose.
  const paintOwn = (theme, brand) => {
    own.replaceSync('');
    if (theme.flat || !suite || !hasBrand(brand)) return;
    const css = suite.appCss(brand);
    own.replaceSync(css);
    if (!brand.accent) return;
    const style = getComputedStyle(document.documentElement);
    const value = (name) => style.getPropertyValue(name).trim();
    const behind = value('--glass-desk').match(/#[0-9a-f]{6}\b/gi) ?? [];
    own.replaceSync(`${css}\n${pageCss(pageAccent(brand.accent, { page: value('--page'), text: value('--text'), behind }))}`);
  };

  AD.applyLook = (settings) => {
    current = settings;
    const theme = AD.theme(AD.themeName(settings));
    if (!theme || !picker) return; // the list has not arrived: the stylesheet's own colours stay
    const root = document.documentElement;
    // The theme, its tone, the look, Crystal's blue version and the typeface go on the page the suite's way. An own font of this app (and 'theme')
    // is not a data-font value, so it is handed over as "the theme's own" and the app's stack is set below.
    const font = settings.uiFont;
    const own = UI_FONTS[font];
    picker.applyChoice(root, { theme: theme.id, mode: settings.themeMode, look: surfaceFor(theme, settings), crystal: settings.crystalBlue, font: own || font === 'theme' ? 'theme' : font }, { themes: list, looks: list.looks }, userFonts);
    root.dataset.flat = String(theme.flat);
    root.dataset.colors = settings.colorSafe ? 'safe' : 'normal';
    let stack = 'var(--font-sans)';
    if (own) stack = own.stack;
    else if (font.startsWith('user:')) stack = root.dataset.font === 'user' ? 'var(--font-reading)' : UI_FONTS.inter.stack;
    else if (font !== 'theme') stack = `var(--font-${font})`;
    root.style.setProperty('--ui-font', stack);
    root.style.setProperty('--text-size', `${settings.textSize}px`);
    paintOwn(theme, settings.brand);
  };

  // Auto follows the computer when it switches between light and dark.
  dark.addEventListener('change', () => {
    if (current?.themeMode !== 'auto') return;
    AD.applyLook(current);
    document.dispatchEvent(new CustomEvent('ad:look', { detail: current })); // the pickers show the one now in use
  });
})();
