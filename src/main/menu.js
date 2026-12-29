'use strict';
// The menu bar, written as plain data so it can be tested without a window, and the list of commands taken from it. Every command in a
// menu can also be run by name from Go to (Ctrl+K, then >), so the menus can stay short. The shape follows RT Markdown Reader's: File,
// Edit, View and Help, rarely used things in submenus, and Help in the suite's order. There's no Reload on purpose: it would throw
// away whatever is half typed.
const { SCREENS } = require('../shared/screens');
const { SURFACES, THEME_LIST, themeNamed } = require('../shared/themes');

const NAME = 'RT Author Desk';

const MODE_LABELS = { light: 'Light', dark: 'Dark', auto: 'Auto (follow the system)' };

/**
 * The Theme menu, drawn from the suite's list: light, dark or auto first, then the colour families every app has, then a menu for each other
 * group in the list's own order. A family a later release adds appears by itself. `choice(family)` and `mode(id, label)` each make one item.
 */
function themeMenu(choice, mode, list = THEME_LIST) {
  const of = (group) => list.families.filter((family) => family.group === group.id).map(choice);
  const [shared, ...more] = list.groups;
  return [
    ...Object.entries(MODE_LABELS).map(([id, label]) => mode(id, label)),
    { type: 'separator' },
    ...of(shared),
    { type: 'separator' },
    ...more.map((group) => ({ label: group.label, submenu: of(group) })),
  ];
}

/**
 * The menus. `send(name, arg)` tells the window what to do, `actions` are the few things the main process does itself, `settings` are
 * the current look (so the checked items are right), `update` is what the updater last said (a version that is ready adds Restart to Update to Help),
 * and the menu is built again whenever one of those changes.
 */
function menuTemplate({ send, actions = {}, settings = {}, version = '', platform = process.platform, name = NAME, update = null }) {
  const isMac = platform === 'darwin';
  const act = (id, label, accelerator, click, extra = {}) => ({ id, label, ...(accelerator ? { accelerator } : {}), click, ...extra });
  const tell = (id, label, accelerator, what = id, arg) => act(id, label, accelerator, () => send(what, arg));
  const separator = { type: 'separator' };
  const about = act('about', `About ${name} ${version}`.trim(), null, () => actions.about?.());
  const preferences = (accelerator) => tell('preferences', 'Preferences…', accelerator);

  // One choice out of several. The menu draws it as a ticked box, because Electron ticks the first of any group of radio items that has
  // nothing chosen, which would show a theme in use in every group. `choice` says what it is to Go to, which calls the chosen one "Current".
  const pick = (id, label, chosen, change) => act(id, label, null, () => actions.changeSettings?.(change), { type: 'checkbox', choice: true, checked: chosen });

  return [
    ...(isMac
      ? [{
          label: name,
          submenu: [about, separator, preferences('Cmd+,'), separator, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, separator, { role: 'quit' }],
        }]
      : []),
    {
      label: 'File',
      submenu: [
        tell('new-book', 'New Book…', 'CmdOrCtrl+N'),
        tell('import-books', 'Bring In Books from a File…', 'CmdOrCtrl+Shift+I'),
        tell('import-sales', 'Bring In Sales from a File…'),
        separator,
        tell('export-all', 'Export Everything…', 'CmdOrCtrl+E'),
        tell('backup-now', 'Back Up Now'),
        ...(isMac ? [] : [separator, preferences('Ctrl+,'), separator, { role: 'quit' }]),
      ],
    },
    {
      label: 'Edit',
      submenu: [{ role: 'undo' }, { role: 'redo' }, separator, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }],
    },
    {
      label: 'View',
      submenu: [
        tell('go-to', 'Go to…', 'CmdOrCtrl+K', 'palette', ''),
        { label: 'Screens', submenu: SCREENS.map((screen) => tell(`go-${screen.key}`, screen.label, screen.accelerator, 'go', screen.key)) },
        separator,
        { label: 'Theme', submenu: themeMenu(
          // A colour keeps light, dark or auto as it is. On auto the window shows the family's light or dark one, as the computer asks.
          (family) => pick(`theme-${family.id}`, family.label, themeNamed(settings.theme)?.family === family.id,
            { theme: family[settings.themeMode === 'dark' ? 'dark' : 'light'], themeMode: settings.themeMode ?? 'auto' }),
          (id, label) => pick(`theme-mode-${id}`, label, settings.themeMode === id,
            id === 'auto' ? { themeMode: id } : { themeMode: id, theme: THEME_LIST.families.find((f) => f.id === (themeNamed(settings.theme)?.family ?? 'recon'))[id] })) },
        { label: 'Look', submenu: Object.entries(SURFACES).map(([key, look]) => pick(`look-${key}`, look.label, settings.surface === key, { surface: key })) },
        act('colour-safe', 'Colour-safe Colours', null, () => actions.changeSettings?.({ colorSafe: !settings.colorSafe }), { type: 'checkbox', checked: Boolean(settings.colorSafe) }),
        tell('customize-theme', 'Customize Theme…'),
        separator,
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        separator,
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
    {
      label: 'Help',
      submenu: [
        tell('help-center', 'Help Center', 'F1', 'help'),
        tell('tutorial', 'Tutorial', null, 'tour'),
        tell('whats-new', 'What’s New', null),
        tell('shortcuts', 'Keyboard Shortcuts', null, 'help', 'shortcuts'),
        tell('command-palette', 'Find a Command…', 'CmdOrCtrl+Shift+K', 'palette', '>'),
        separator,
        act('report-problem', 'Report a Problem…', null, () => actions.reportProblem?.()),
        act('check-updates', 'Check for Updates…', null, () => actions.checkForUpdates?.()),
        // Once the update card is put off with Later, this is the way back to it. Only while a version is downloaded and ready.
        ...(update?.state === 'ready' && update.version ? [act('restart-update', `Restart to Update (${update.version})`, null, () => actions.installUpdate?.())] : []),
        separator,
        about,
      ],
    },
  ];
}

// Every command in the menus, by its id, with where it is. Separators, standard roles (copy, quit) and items with no action are left
// out, because Go to can only run what has an action of its own.
function collectCommands(items, trail = [], out = new Map()) {
  for (const item of items) {
    if (item.type === 'separator' || item.role) continue;
    if (Array.isArray(item.submenu)) {
      collectCommands(item.submenu, [...trail, item.label], out);
      continue;
    }
    if (typeof item.click !== 'function' || !item.id || out.has(item.id)) continue;
    out.set(item.id, {
      key: item.id, label: item.label, path: trail.join(' › '), accelerator: item.accelerator ?? '',
      kind: item.choice ? 'radio' : item.type ?? 'command', checked: Boolean(item.checked), click: item.click,
    });
  }
  return out;
}

// What the window is told: everything but the action itself.
const commandList = (registry) => [...registry.values()].map(({ click, ...rest }) => rest);

// Runs one by its id. Anything that isn't a command does nothing.
function runCommand(registry, key) {
  const command = typeof key === 'string' ? registry.get(key) : null;
  if (!command) return false;
  command.click();
  return true;
}

// The real menu bar, and the commands in it. Electron is only loaded here, so everything above can be tested in plain Node.
function buildMenu(options) {
  const { Menu } = require('electron');
  const template = menuTemplate(options);
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  return collectCommands(template);
}

module.exports = { NAME, buildMenu, collectCommands, commandList, menuTemplate, runCommand, themeMenu };
