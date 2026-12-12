'use strict';
// Puts a theme on the page. The themes are the suite's shared ones: their colours are in shared/theme/theme.css, picked by data-theme on the
// root element, with the Metallic and Glass looks picked by data-surface. The font and text size come from the settings. Your own colours from
// Customize Theme go in a stylesheet made here: the page's policy allows that, and writing a style into the page's HTML it does not, which
// nothing here does.
(() => {
  const { AUTO, AUTO_THEMES, UI_FONTS } = window.ADThemes;
  const { hasBrand, pageAccent, pageCss, solidSurface } = window.ADBrand;
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  let current = null;
  let list = { groups: [], themes: [] };
  let suite = null; // the suite's brand.js, which writes the CSS for your own colours

  const own = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, own];

  // The list of themes and the suite's colour code, fetched once before anything is drawn.
  AD.loadThemes = async () => {
    const [themes, shared] = await Promise.all([window.desk.themes(), import('./shared/theme/brand.js')]);
    list = themes;
    suite = shared;
  };

  AD.theme = (id) => list.themes.find((theme) => theme.id === id) ?? null;
  AD.themeName = (settings) => {
    if (settings.theme !== AUTO) return settings.theme;
    return dark.matches ? AUTO_THEMES.dark : AUTO_THEMES.light; // by what the computer asks for
  };
  AD.suiteColors = () => suite;

  // The themes to choose from, as one plain list that wraps (RT Markdown Reader's layout): Auto first, then the shared ten, then a heading for each
  // other group in the list's order. Each is a button with a three-colour swatch and its name, so nothing scrolls inside it. `id` is the
  // list's own id (the pop-up and Preferences each have one); `onPick` gets the theme chosen. `show(theme)` marks the one in use.
  AD.themePicker = (id, onPick) => {
    const buttons = [];
    const choice = (value, label, swatch) => {
      const dot = AD.h('span', { class: 'theme-sw', 'aria-hidden': 'true' });
      if (swatch) for (const [name, colour] of Object.entries({ desk: swatch.desk, page: swatch.page, accent: swatch.accent })) dot.style.setProperty(`--sw-${name}`, colour);
      const button = AD.h('button', { type: 'button', class: 'seg-btn', 'data-theme-choice': value, 'aria-pressed': 'false', title: label, onclick: () => onPick(value) },
        swatch ? dot : null, AD.h('span', { class: 'theme-name' }, label));
      buttons.push(button);
      return button;
    };
    const wide = (themes) => themes.some((theme) => theme.label.length > 14);
    const row = (children, name, extra = '') => AD.h('div', { class: `seg seg-themes${extra}`, role: 'group', 'aria-label': name }, children);
    const parts = list.groups.map((group) => {
      const themes = list.themes.filter((theme) => theme.group === group.id);
      const buttonsOf = themes.map((theme) => choice(theme.id, theme.label, theme.swatch));
      if (group.id === 'shared') {
        // Auto and the ten the apps share sit straight under the picker's own heading, so the group has no heading of its own.
        const auto = choice(AUTO, 'Auto (follow the system)');
        auto.classList.add('theme-auto');
        return [row([auto, ...buttonsOf], group.label)];
      }
      return [AD.h('div', { class: 'pop-label', 'aria-hidden': 'true' }, group.label), row(buttonsOf, group.label, wide(themes) ? ' one' : '')];
    });
    const node = AD.h('div', { id, class: 'theme-picker' }, parts.flat());
    const show = (theme) => {
      node.dataset.value = theme;
      for (const button of buttons) {
        const chosen = button.dataset.themeChoice === theme;
        button.setAttribute('aria-pressed', String(chosen));
        button.classList.toggle('active', chosen);
      }
    };
    return { node, show };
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

  // Why the look on the page is not the one chosen, or nothing when it is.
  AD.lookNote = (settings) => {
    const theme = AD.theme(AD.themeName(settings));
    if (theme?.flat) return `${theme.label} stays solid, because a finish would only make it harder to read.`;
    if (theme && settings.surface === 'glass' && solidSurface(theme, settings.brand)) return 'Glass stays solid while you use your own panel or background colour, because frosted colour could make the words hard to read.';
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
    if (!theme) return; // the list has not arrived: the stylesheet's own colours stay
    const root = document.documentElement;
    root.dataset.theme = theme.id;
    root.dataset.tone = theme.tone;
    root.dataset.flat = String(theme.flat);
    root.dataset.colors = settings.colorSafe ? 'safe' : 'normal';
    root.dataset.surface = surfaceFor(theme, settings);
    root.style.setProperty('--ui-font', UI_FONTS[settings.uiFont].stack);
    root.style.setProperty('--text-size', `${settings.textSize}px`);
    paintOwn(theme, settings.brand);
  };

  // Auto follows the computer when it switches between light and dark.
  dark.addEventListener('change', () => {
    if (current?.theme === AUTO) AD.applyLook(current);
  });
})();
