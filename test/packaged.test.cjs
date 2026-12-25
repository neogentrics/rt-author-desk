'use strict';
// Opens the window of a real build (an installed one, or the unpacked folder electron-builder makes) and checks that it draws: the toolbar,
// the sidebar, the first screen, with nothing in the console. The self-test proves the build's storage and catalog work, but it has no window,
// so a build that left out a file the window needs (a script, the fonts, the icon) would pass it and open blank. This is what catches that.
// It runs when RTAD_PACKAGED_APP names the program to start, which the pipeline does after building.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launch } = require('./e2e/driver.cjs');

const program = process.env.RTAD_PACKAGED_APP;
const skip = !program && 'set RTAD_PACKAGED_APP to the program of a built copy of the app to try it';

test('the window of the built app opens and draws, with nothing wrong in the console', { skip, timeout: 90_000 }, async () => {
  assert.ok(fs.existsSync(program), `${program} exists`);
  const app = await launch({ packaged: program });
  try {
    // The page is drawn: the sidebar has every screen, the toolbar has its buttons, and the first screen has its heading.
    const drawn = await app.run(`({
      screens: document.querySelectorAll('#nav a').length,
      tools: document.querySelectorAll('#toolbar > .tb-group button').length,
      heading: document.querySelector('main h1')?.textContent ?? '',
      icon: Boolean(document.querySelector('.tb-btn svg')),
      font: getComputedStyle(document.body).fontFamily,
    })`);
    assert.equal(drawn.screens, await app.run('window.ADScreens.SCREENS.length'), 'every screen is in the sidebar');
    assert.equal(drawn.tools, 6, 'every button is on the toolbar');
    assert.ok(drawn.heading.length > 0, 'the first screen has its heading');
    assert.equal(drawn.icon, true, 'the toolbar draws its icons');

    // The scripts, the styles and the pictures it needs are all there: opening the windows that load more of them draws them too.
    assert.equal(await app.run('window.desk.runCommand("about")'), true);
    await app.until("document.querySelector('dialog#about[open]')", 'About to open');
    // The picture is fetched after the dialog opens, so wait for it rather than reading its size the instant the dialog is there.
    await app.until("document.querySelector('.about-logo').naturalWidth > 0", 'the icon About shows to load');
    await app.key('Escape');
    await app.run('void AD.openHelp()');
    await app.until("document.querySelector('dialog#help[open]') && document.querySelectorAll('.help-nav button').length > 10", 'the Help Center to fill');
    await app.key('Escape');
    const fonts = await app.run("document.fonts.ready.then(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family))");
    assert.ok(fonts.length >= 1, `the fonts that travel with the app load (${fonts})`);

    // The shared themes are in the build and take effect: a theme, a finish, and the suite's colour code, which is loaded on its own.
    await app.run("AD.setLook({ theme: 'plum', surface: 'metallic', brand: { accent: '#ffd166', panel: '#12355b' } }).then(() => true)");
    const themed = await app.run(`({ theme: document.documentElement.dataset.theme, metal: getComputedStyle(document.querySelector('.toolbar')).getPropertyValue('--m-sheen-bar').trim() !== '',
      panel: getComputedStyle(document.querySelector('.toolbar')).getPropertyValue('--page').trim(), fill: getComputedStyle(document.documentElement).getPropertyValue('--accent-fill').trim() })`);
    // Metallic draws the bars as steel, over a chosen panel colour, and the app says so. Solid shows the colour.
    assert.deepEqual([themed.theme, themed.metal, themed.fill], ['plum', true, '#ffd166']);
    assert.match(await app.run("AD.lookNote({ theme: 'plum', themeMode: 'dark', surface: 'metallic', brand: { panel: '#12355b' } })"), /panel colour does not show/);
    await app.run("AD.setLook({ surface: 'solid' }).then(() => true)");
    assert.equal(await app.run("getComputedStyle(document.querySelector('.toolbar')).getPropertyValue('--page').trim()"), '#12355b');

    // It is the built copy that is running, with its own version and a library it could open.
    const info = await app.run('window.desk.info()');
    assert.match(info.version, /^\d+\.\d+\.\d+/);
    assert.equal(info.library.ok, true, 'the library opens');
    assert.deepEqual(app.problems, [], 'nothing was reported wrong by the page');
  } finally {
    await app.close();
  }
});

test('the built app has its Electron safety switches set, so it cannot be made to run other code or open a debugger from outside', { skip }, async () => {
  const { FuseV1Options, getCurrentFuseWire } = require('@electron/fuses');
  const wire = await getCurrentFuseWire(program);
  const state = (option) => String.fromCharCode(wire[option]); // '0' is off, '1' is on, 'r' is removed from this Electron
  assert.equal(state(FuseV1Options.RunAsNode), '0', 'the app cannot be started as a plain Node program (ELECTRON_RUN_AS_NODE)');
  assert.equal(state(FuseV1Options.EnableNodeOptionsEnvironmentVariable), '0', 'NODE_OPTIONS is ignored');
  assert.equal(state(FuseV1Options.EnableNodeCliInspectArguments), '0', 'the --inspect flags are ignored');
  assert.equal(state(FuseV1Options.OnlyLoadAppFromAsar), '1', 'it loads its code only from its own archive');
});
