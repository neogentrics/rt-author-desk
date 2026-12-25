'use strict';
// How the app looks, and the other settings, as data. The themes are the Recon Towers suite's shared ones, taken in from recon-theme at a tag
// (src/renderer/shared/theme/, never edited here: see scripts/theme-sync.mjs). Their colours are in its theme.css, and its themes.json lists
// them. Nothing here repeats either: a theme a later release adds shows up by itself.

// Customize Theme's colours are checked by brand.js. The main process loads it as a module, and the window has already loaded it as a script.
const themesBrand = typeof require === 'function' ? require('./brand') : window.ADBrand;
// The list of themes. The main process and the tests read the file. The window asks the main process for it (see look.js), so there it is null.
const THEME_LIST = typeof require === 'function' ? require('../renderer/shared/theme/themes.json') : null;
// The suite's looks and typefaces (v0.7.0), read the same way. The window gets them with the themes (see look.js).
const LOOK_LIST = typeof require === 'function' ? require('../renderer/shared/theme/looks.json') : null;
const FONT_LIST = typeof require === 'function' ? require('../renderer/shared/theme/fonts.json') : null;

// Colours come in families, each with a light and a dark theme. `themeMode` says which of the two shows: light, dark, or auto, which follows
// the computer. Before 1.14 Auto was saved as the theme's name, 'system'.
const AUTO = 'system';
const MODES = ['light', 'dark', 'auto'];
const DEFAULT_THEME = 'light';
// The finish on top of a theme. A theme the list calls flat (High Contrast) takes none.
const SURFACES = { solid: { label: 'Solid' }, metallic: { label: 'Metallic' }, glass: { label: 'Glass' }, crystal: { label: 'Crystal' }, neon: { label: 'Neon Glow' }, matte: { label: 'Matte' }, retro: { label: 'Retro CRT' }, holographic: { label: 'Holographic' }, carbon: { label: 'Carbon' } };

// The theme a saved name means: its id, or an older name the list says means exactly that theme.
const themeNamed = (name, list = THEME_LIST) => list.themes.find((theme) => theme.id === name) ?? list.themes.find((theme) => theme.aliases.includes(name)) ?? null;
// The theme that shows: the chosen family's light or dark one, as the mode says. `systemDark` is what the computer asks for.
const shownTheme = (settings, systemDark, list) => {
  const theme = themeNamed(settings.theme, list);
  const family = theme && list.families.find((item) => item.id === theme.family);
  if (!family) return settings.theme;
  const tone = settings.themeMode === 'auto' ? (systemDark ? 'dark' : 'light') : settings.themeMode;
  return family[tone] ?? theme.id;
};
// A theme that was saved and has since been taken out gives the family that replaces it. This is the sentence that says so, once, or nothing.
const replacedNotice = (saved, list = THEME_LIST) => {
  if (typeof saved !== 'string' || saved === AUTO || list.themes.some((theme) => theme.id === saved)) return '';
  const now = list.themes.find((theme) => theme.replaces?.includes(saved));
  if (!now) return '';
  const was = saved.split('-')[0].replace(/^./, (letter) => letter.toUpperCase());
  return `The theme ${was} is now ${list.families.find((item) => item.id === now.family).label}. You can change it under Preferences, Appearance.`;
};

// ---- Names saved by 1.2.1 and before ----------------------------------------------------------------------------------------------
// Two of this app's names mean something else in the shared list, so they are changed once, in a settings file an older version wrote. Doing it
// on every start would be wrong: "evergreen" is now a different theme, and someone who picks it must keep it. And someone who turns Glass off
// under Aero must not get it back. `themeNames` in the file says it has been done.
const THEME_NAMES = 2;
const RENAMED = { evergreen: 'evergreen-soft' }; // this app's Evergreen is the shared Evergreen Soft
const WAS_GLASS_BY_ITSELF = ['aero']; // Aero was see-through with Glass off. Now that is the Glass look, so it is turned on for them

function migrateSettings(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved) || !Object.keys(saved).length || saved.themeNames === THEME_NAMES) return saved;
  const { glass, ...next } = saved;
  if (typeof saved.theme === 'string' && Object.hasOwn(RENAMED, saved.theme)) next.theme = RENAMED[saved.theme];
  next.surface = glass === true || WAS_GLASS_BY_ITSELF.includes(saved.theme) ? 'glass' : 'solid';
  next.themeNames = THEME_NAMES;
  return next;
}

// The fonts for the app's own text. Inter and Atkinson Hyperlegible travel with the app; the rest are on the computer already.
const UI_FONTS = {
  inter: { label: 'Inter', stack: "'Inter', 'Segoe UI', system-ui, sans-serif" },
  system: { label: 'System', stack: "'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif" },
  atkinson: { label: 'Atkinson Hyperlegible (easier to read)', stack: "'Atkinson Hyperlegible', Verdana, sans-serif" },
  arial: { label: 'Arial', stack: "Arial, Helvetica, 'Liberation Sans', sans-serif" },
  calibri: { label: 'Calibri', stack: "Calibri, Carlito, 'Segoe UI', sans-serif" },
  verdana: { label: 'Verdana', stack: "Verdana, 'DejaVu Sans', Geneva, sans-serif" },
  tahoma: { label: 'Tahoma', stack: "Tahoma, Geneva, 'DejaVu Sans', sans-serif" },
  trebuchet: { label: 'Trebuchet MS', stack: "'Trebuchet MS', 'Fira Sans', sans-serif" },
};

// The font choice, as saved in `uiFont`: one of this app's own fonts above (what it has always saved), 'theme' (whatever the theme sets), one of the
// suite's typefaces by its id, or 'user:' and the file name of a font the person added. Anything else is the default, never a blank page.
const FONT_FAMILIES = (FONT_LIST?.families ?? []).map((family) => family.id);
const cleanFont = (value) => {
  if (typeof value !== 'string') return DEFAULT_SETTINGS.uiFont;
  if (Object.hasOwn(UI_FONTS, value) || value === 'theme' || FONT_FAMILIES.includes(value)) return value;
  return /^user:[^\u0000-\u001f\u007f/\\]{1,120}$/u.test(value) ? value : DEFAULT_SETTINGS.uiFont;
};

const BACKUP_EVERY = { off: { label: 'Off' }, hour: { label: 'Every hour' }, day: { label: 'Every day' }, week: { label: 'Every week' } };

const DEFAULT_SETTINGS = {
  theme: DEFAULT_THEME,
  themeMode: 'auto',
  surface: 'solid',
  colorSafe: false,
  crystalBlue: false, // Crystal's blue version, with orange buttons
  uiFont: 'inter',
  textSize: 15,
  brand: { accent: '', panel: '', background: '' }, // your own colours, from Customize Theme: each #rrggbb, or empty for the theme's own
  backupFolder: '',
  backupEvery: 'off',
  backupKeep: 10,
  autoUpdate: true, // look for a newer version by itself, every few hours, from GitHub (nothing from the library is sent)
  appLink: false, // let other Recon Towers apps link with this one. Off until it is turned on: while it is off nothing listens (see main/linking.js)
  calculatorChoice: '', // what the Quick calculator button does while RT Calculator isn't installed: ask (empty), 'install' or 'system'
  welcomed: false,
  seenVersion: '', // the version whose What's new was last shown; only the app writes it
  themeNames: THEME_NAMES, // the theme names in this file are today's (see migrateSettings)
};

const LIMITS = { textSize: [13, 22], backupKeep: [1, 100] };

// Anything unknown falls back to the default, so a damaged settings file can't stop the app opening.
function cleanSettings(input) {
  const source = input && typeof input === 'object' ? input : {};
  const within = (name) => {
    const value = Number(source[name]);
    const [low, high] = LIMITS[name];
    return Number.isFinite(value) && value >= low && value <= high ? Math.round(value) : DEFAULT_SETTINGS[name];
  };
  const known = (value, table, name) => (typeof value === 'string' && Object.hasOwn(table, value) ? value : DEFAULT_SETTINGS[name]);
  const follows = source.theme === AUTO || source.theme === 'auto';
  const named = follows ? null : themeNamed(source.theme);
  return {
    theme: named?.id ?? DEFAULT_SETTINGS.theme, // an unknown name is the usual one, never a blank page
    themeMode: !follows && MODES.includes(source.themeMode) ? source.themeMode : named?.tone ?? 'auto', // a theme saved by itself keeps its tone
    surface: known(source.surface, SURFACES, 'surface'),
    colorSafe: source.colorSafe === true,
    crystalBlue: source.crystalBlue === true,
    brand: themesBrand.cleanBrand(source.brand),
    uiFont: cleanFont(source.uiFont),
    textSize: within('textSize'),
    backupFolder: typeof source.backupFolder === 'string' && source.backupFolder.length <= 1024 ? source.backupFolder : '',
    backupEvery: known(source.backupEvery, BACKUP_EVERY, 'backupEvery'),
    backupKeep: within('backupKeep'),
    autoUpdate: source.autoUpdate !== false, // on unless it was turned off
    appLink: source.appLink === true, // off unless it was turned on: only a real yes counts
    calculatorChoice: ['install', 'system'].includes(source.calculatorChoice) ? source.calculatorChoice : '',
    welcomed: source.welcomed === true,
    seenVersion: /^\d{1,4}\.\d{1,4}\.\d{1,4}(-[0-9A-Za-z.]{1,20})?$/.test(source.seenVersion) ? source.seenVersion : '',
    themeNames: THEME_NAMES,
  };
}

const themesApi = { AUTO, BACKUP_EVERY, DEFAULT_SETTINGS, FONT_LIST, LIMITS, LOOK_LIST, MODES, SURFACES, THEME_LIST, THEME_NAMES, UI_FONTS, cleanSettings, migrateSettings, replacedNotice, shownTheme, themeNamed };
// The main process loads this as a module, and the window loads it as a plain script.
if (typeof module !== 'undefined' && module.exports) module.exports = themesApi;
else window.ADThemes = themesApi;
