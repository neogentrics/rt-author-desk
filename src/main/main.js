'use strict';
// Opens the encrypted library and the window. The catalog is in v1.0's first test build; the money follows (ROADMAP.md).
const fs = require('node:fs');
const { yearEndCsv } = require('./year-end');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, clipboard, dialog, ipcMain, safeStorage, screen, session, shell, powerMonitor } = require('electron');
const { createApi } = require('./api');
const { buildMenu, commandList, runCommand } = require('./menu');
const { Settings } = require('./settings');
const { FONT_LIST, LOOK_LIST, THEME_LIST } = require('../shared/themes');
const { BookImportError } = require('./books-import');
const { SalesImportError } = require('./sales-import');
const { BackupError, BackupSchedule, restoreBackup, verifyBackup } = require('./backups');
const { saveWindowState, windowPlace } = require('./window-state');
const { ExportError, exportAll } = require('./export');
const { UploadError, exportForUpload } = require('./upload-export');
const { KINDS, filesOf } = require('../shared/upload-files');
const { Claude } = require('./claude');
const { desktopFiles, findClaudeCode } = require('./claude/setup');
const { ToolError } = require('./claude/text');
const { launchPathFor, sharedFolder, writeInstalled } = require('./installed');
const quickCalculator = require('./quick-calculator');
const { Linking, questionFor } = require('./linking');
const { MadeList } = require('./made-list');
const { CatalogError } = require('./catalog');
const { ImportError } = require('./importer');
const { Library } = require('./storage/library');
const { fillSample } = require('./sample');
const { RELEASES_URL, Updater } = require('./updater');
const { detailsText, osName } = require('../shared/about');
const { due } = require('./core/whats-new-notes/notes');
const { SUITE_IDS } = require('../shared/suite-apps');
const { today: todayOf } = require('../shared/dates');
const { selfTest } = require('./self-test');
const { refusePortable } = require('./core/system-check/system-check');
const { createCloseGuard } = require('./core/close-guard/close-guard');
const { WEB_PREFERENCES, keepSpellingOffline, denyPermissions, fromApp: requestIsFromApp, lockDown } = require('./window-security');

const REPO_URL = 'https://github.com/neogentrics/rt-author-desk';
const selfTestArg = process.argv.find((arg) => arg.startsWith('--self-test='));

if (selfTestArg) {
  app.whenReady().then(() => {
    const report = selfTest({ packaged: app.isPackaged, version: app.getVersion() });
    const file = selfTestArg.slice('--self-test='.length);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
    app.exit(report.ok ? 0 : 1);
  });
} else if (refusePortable({ app, dialog, name: 'RT Author Desk' })) {
  // The portable file on a Windows the app doesn't support: it has said so, and is closing.
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let real = null; // { library, api, opened }: the person's own library
  let sample = null; // { library, api, dir }: the made-up catalog, while the tour or a look around is open
  let window = null;
  let settings = null; // how the person likes things (the look, backups, whether to look for updates), made once the app is ready
  let linking = null; // App Link: off until the person turns it on, and then the only thing that listens (see linking.js)
  const active = () => sample ?? real;
  // A request is answered only when it comes from the app's own page (see window-security.js), and every handler below asks first.
  const fromApp = (event) => requestIsFromApp(event, window);
  const NOT_FROM_APP = { ok: false, message: 'That request did not come from the app.' };

  // What the updater says goes to the window (the update card) and into the Help menu (Restart to Update, once a version is ready).
  let menuAgain = () => {};
  const updater = new Updater((status) => { window?.webContents.send('desk:menu', 'update-status', status); menuAgain(); }, { autoCheck: () => settings?.values.autoUpdate !== false });
  // Only the tests of the app run from its source (never an installed copy) can say an update is ready, so the card can be looked at and clicked.
  const fakeUpdate = !app.isPackaged && /^\d+\.\d+\.\d+$/.test(process.env.RTAD_FAKE_UPDATE ?? '') ? { state: 'ready', version: process.env.RTAD_FAKE_UPDATE } : null;
  const updateNow = () => fakeUpdate ?? updater.status;

  const show = () => {
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  };
  app.on('second-instance', show);

  // Asks for a file. The tests that drive the real app can't click a native dialog, so when the app is run from its source (never
  // an installed copy) they can name the file in RTAD_TEST_FILES, as {"books": "/path"} or {"report": "/path"}.
  const chooseFile = async (kind, options) => {
    if (!app.isPackaged && process.env.RTAD_TEST_FILES) {
      const file = JSON.parse(process.env.RTAD_TEST_FILES)[kind];
      return file ? { canceled: false, filePaths: [file] } : { canceled: true, filePaths: [] };
    }
    return dialog.showOpenDialog(window, options);
  };

  // The made-up catalog lives in its own library, which is thrown away when it's left, so it can't touch the real one.
  const sampleDir = () => path.join(app.getPath('userData'), 'sample-library');
  const leaveSample = () => {
    if (!sample) return;
    sample.library.close();
    fs.rmSync(sample.dir, { recursive: true, force: true });
    sample = null;
  };
  const startSample = () => {
    leaveSample();
    fs.rmSync(sampleDir(), { recursive: true, force: true });
    const library = new Library(sampleDir()).open();
    fillSample(library, todayOf());
    sample = { library, api: createApi(library, { locale: app.getLocale() }), dir: sampleDir() };
  };

  // What the About window shows, and what goes into a bug report. Nothing in it is about the person or what is in the library.
  const aboutDetails = () => ({
    version: app.getVersion(),
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_DIR),
    year: new Date().getFullYear(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    os: osName(process.platform, os.release(), process.arch),
    libraryFolder: path.join(app.getPath('userData'), 'library'),
  });

  async function checkForUpdatesFromMenu() {
    const result = await updater.check();
    const messages = {
      current: `You have the latest version, ${app.getVersion()}.`,
      downloading: `Version ${result.version} is downloading. You'll be asked to restart when it's ready.`,
      ready: `Version ${result.version} is ready. Choose Restart to Update (${result.version}) in the Help menu, or on the card at the bottom of the window.`,
      available: `Version ${result.version} is available.`,
      off: 'Updates are off in this copy of the app, which is how it behaves when it is run from its source.',
      unsupported: result.message, // a Windows newer versions don't support keeps the copy it has
      error: result.reason === 'busy' ? result.message : `Couldn't check for updates: ${result.message}`, // busy: the message is already a whole sentence
    };
    // A build that can't replace itself is given the way to the download page here too, since the card may have been put off with Later.
    const offerPage = result.state === 'available';
    const { response } = await dialog.showMessageBox(window, { type: 'info', message: messages[result.state] ?? messages.current, ...(offerPage ? { buttons: ['Open the download page', 'Close'], defaultId: 0, cancelId: 1 } : {}) });
    if (offerPage && response === 0) shell.openExternal(RELEASES_URL);
  }

  // Every page the app ever makes is locked in the same way, before it is made: it can't open another window, go anywhere else or hold a web view.
  app.on('web-contents-created', (_event, contents) => lockDown(contents, (url) => shell.openExternal(url)));

  app.whenReady().then(() => {
    // Nothing in the window may reach the network. Reports come in as files you choose.
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
      callback({ cancel: !details.url.startsWith('file://') && !details.url.startsWith('devtools://') });
    });
    denyPermissions(session.defaultSession);
    keepSpellingOffline(session.defaultSession); // before any window is made

    // Says this app is installed, and which version, for the other Recon Towers apps. It is written each time the app starts, so an
    // update changes the version in it. Only an installed copy says so: running from the source doesn't (the tests name a path instead).
    try {
      // Only an installed copy says it is installed. The tests, which run from the source, name a path of their own, and an installed copy
      // ignores that, so nothing in its environment can choose what another Recon Towers app is told to start.
      const launch = (!app.isPackaged && process.env.RTAD_INSTALLED_LAUNCH) || (app.isPackaged ? launchPathFor({ execPath: process.execPath, appImage: process.env.APPIMAGE }) : null);
      if (launch) writeInstalled(sharedFolder({ home: app.getPath('home'), packaged: app.isPackaged }), { version: app.getVersion(), launch });
    } catch (error) {
      console.error('[installed list]', error.message); // the app works the same without it
    }

    // A made-up catalog left behind by a crash is cleared away.
    fs.rmSync(sampleDir(), { recursive: true, force: true });

    // What another app has sent word of, waiting to be accepted.
    const made = new MadeList(app.getPath('userData'));
    let opened = null;
    try {
      const library = new Library(path.join(app.getPath('userData'), 'library')).open();
      real = { library, api: createApi(library, { locale: app.getLocale(), made }) };
      opened = { ok: true, ...library.info() };
    } catch (error) {
      opened = { ok: false, message: error.message };
    }
    ipcMain.handle('desk:info', (event) => (fromApp(event) ? { version: app.getVersion(), platform: process.platform, library: opened, sample: Boolean(sample), update: updateNow() } : null));
    // The window's only way to the library: one allowlisted call, and only from this app's own page.
    ipcMain.handle('desk:call', (event, name, args) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (!active()) return { ok: false, message: 'Your library is not open.' };
      return active().api.call(name, args);
    });

    ipcMain.handle('desk:start-sample', (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      try {
        startSample();
        return { ok: true };
      } catch (error) {
        console.error('[start-sample]', error);
        return { ok: false, message: "The made-up catalog couldn't be made. Nothing of yours was changed." };
      }
    });
    ipcMain.handle('desk:leave-sample', (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      leaveSample();
      return { ok: true };
    });

    // A report is chosen here, in the main process, and read here. The window only ever sees what the app says is in it,
    // and then asks to accept it by the number it was given.
    // Match your columns: a report from a store the app has no reader for. The file is chosen and read here, never by the window.
    ipcMain.handle('desk:pick-columns-file', async (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (sample) return { ok: false, message: 'This is a made-up catalog, so there is nothing to import into. Leave it first.' };
      if (!real) return { ok: false, message: 'Your library is not open.' };
      const choice = await chooseFile('columns', {
        title: 'Choose a sales report',
        properties: ['openFile'],
        filters: [{ name: 'Sales reports (.csv, .xlsx)', extensions: ['csv', 'txt', 'tsv', 'xlsx'] }],
      });
      if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
      try {
        const file = choice.filePaths[0];
        if (fs.statSync(file).size > 50 * 1024 * 1024) return { ok: false, message: 'That file is too big to be a sales report.' };
        return { ok: true, value: real.api.importer.openColumns(fs.readFileSync(file), path.basename(file)) };
      } catch (error) {
        if (error instanceof ImportError) return { ok: false, message: error.message };
        console.error('[pick-columns-file]', error);
        return { ok: false, message: "That file couldn't be read, and nothing was imported." };
      }
    });
    // An ad report or a list of counts for Promotion, chosen and read here like any other file.
    ipcMain.handle('desk:pick-table-file', async (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (sample) return { ok: false, message: 'This is a made-up catalog, so there is nothing to import into. Leave it first.' };
      if (!real) return { ok: false, message: 'Your library is not open.' };
      const choice = await chooseFile('table', {
        title: 'Choose a file',
        properties: ['openFile'],
        filters: [{ name: 'Tables (.csv, .xlsx)', extensions: ['csv', 'txt', 'tsv', 'xlsx'] }],
      });
      if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
      try {
        const file = choice.filePaths[0];
        if (fs.statSync(file).size > 20 * 1024 * 1024) return { ok: false, message: 'That file is too big. Export a shorter range of dates.' };
        return { ok: true, value: real.api.promotion.open(fs.readFileSync(file), path.basename(file)) };
      } catch (error) {
        if (error instanceof CatalogError) return { ok: false, message: error.message };
        console.error('[pick-table-file]', error);
        return { ok: false, message: "That file couldn't be read, and nothing was brought in." };
      }
    });
    ipcMain.handle('desk:pick-report', async (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (sample) return { ok: false, message: 'This is a made-up catalog, so there is nothing to import into. Leave it first.' };
      if (!real) return { ok: false, message: 'Your library is not open.' };
      const choice = await chooseFile('report', {
        title: 'Choose a sales report',
        properties: ['openFile'],
        filters: [{ name: 'Sales reports (.xlsx, .csv)', extensions: ['xlsx', 'csv'] }],
      });
      if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
      try {
        const file = choice.filePaths[0];
        if (fs.statSync(file).size > 50 * 1024 * 1024) return { ok: false, message: 'That file is too big to be a sales report.' };
        return { ok: true, value: real.api.importer.preview(fs.readFileSync(file), path.basename(file)) };
      } catch (error) {
        if (error instanceof ImportError) return { ok: false, message: error.message };
        console.error('[pick-report]', error);
        return { ok: false, message: "That file couldn't be read, and nothing was imported." };
      }
    });

    // A spreadsheet of books is chosen and read here too. The window gets the headings and a few rows to match columns with.
    ipcMain.handle('desk:pick-books-file', async (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (!active()) return { ok: false, message: 'Your library is not open.' };
      const choice = await chooseFile('books', {
        title: 'Choose a spreadsheet of books',
        properties: ['openFile'],
        filters: [{ name: 'Spreadsheets saved as CSV', extensions: ['csv', 'txt', 'tsv'] }],
      });
      if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
      try {
        const file = choice.filePaths[0];
        if (fs.statSync(file).size > 20 * 1024 * 1024) return { ok: false, message: 'That file is too big to be a list of books.' };
        return { ok: true, value: active().api.booksImporter.open(fs.readFileSync(file), path.basename(file)) };
      } catch (error) {
        if (error instanceof BookImportError) return { ok: false, message: error.message };
        console.error('[pick-books-file]', error);
        return { ok: false, message: "That file couldn't be read, and nothing was brought in." };
      }
    });

    // And a file of direct sales.
    ipcMain.handle('desk:pick-sales-file', async (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (!active()) return { ok: false, message: 'Your library is not open.' };
      const choice = await chooseFile('sales', {
        title: 'Choose a file of sales',
        properties: ['openFile'],
        filters: [{ name: 'Spreadsheets saved as CSV', extensions: ['csv', 'txt', 'tsv'] }],
      });
      if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
      try {
        const file = choice.filePaths[0];
        if (fs.statSync(file).size > 20 * 1024 * 1024) return { ok: false, message: 'That file is too big to be a list of sales.' };
        return { ok: true, value: active().api.salesImporter.open(fs.readFileSync(file), path.basename(file)) };
      } catch (error) {
        if (error instanceof SalesImportError) return { ok: false, message: error.message };
        console.error('[pick-sales-file]', error);
        return { ok: false, message: "That file couldn't be read, and nothing was brought in." };
      }
    });

    // How it looks lives beside the library, so it's right before anything is opened.
    settings = new Settings(app.getPath('userData'));
    ipcMain.handle('desk:settings', (event) => (fromApp(event) ? settings.values : null));

    // App Link. Nothing is made, and nothing listens, until the switch in Preferences is on. Another app that asks to link only ever asks: the
    // question below is answered by the person, here, every time, and nothing in the library is given to it.
    const system = { available: () => safeStorage.isEncryptionAvailable(), seal: (text) => safeStorage.encryptString(text), open: (bytes) => safeStorage.decryptString(bytes) };
    // A computer with no screen lock or key ring (a test machine) has no safe place for a key, and then nothing is linked. The tests of the linking itself
    // name a stand-in that only scrambles; an installed copy ignores that, so nothing in its environment can weaken where keys are kept.
    const standIn = { available: () => true, seal: (text) => Buffer.from(text, 'utf8').reverse(), open: (bytes) => Buffer.from(bytes).reverse().toString('utf8') };
    const keeper = !app.isPackaged && process.env.RTAD_LINK_KEEPER === 'test' ? standIn : system;
    const askToLink = async (who) => {
      // The tests that drive the real app can't click a native dialog, so an app run from its source (never an installed copy) can have its answer named.
      if (!app.isPackaged && process.env.RTAD_LINK_ANSWER) return process.env.RTAD_LINK_ANSWER === 'yes';
      show(); // bring the window forward, so the question can't wait unseen behind it
      const options = questionFor(who, { known: SUITE_IDS.includes(who.id) });
      const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options);
      return response === 0;
    };
    const madeArrived = (record) => {
      const kept = made.add(record);
      if (kept) window?.webContents.send('desk:menu', 'made-arrived');
      return kept;
    };
    linking = new Linking({ settings, keeper, ask: askToLink, received: madeArrived, root: app.getPath('userData'), home: app.getPath('home'), version: app.getVersion(), packaged: app.isPackaged });
    // Makes what is listening match the switch. If it can't (no room for its socket, say), the switch goes back off, so it never says on when it isn't.
    const applyLink = async () => {
      try {
        await linking.apply();
      } catch (error) {
        console.error('[app link]', error.message);
        settings.save({ appLink: false });
        await linking.stop();
      }
    };
    applyLink();
    // Another app's Link all starts this app with nothing to say who did, so it leaves a small file first (link-all-marker.js). With App Link off, the
    // person is asked once, here: their click on this question is what turns it on and agrees to linking with that one app.
    const confirmTurnOn = async (who) => {
      if (!app.isPackaged && process.env.RTAD_LINK_ANSWER) return process.env.RTAD_LINK_ANSWER === 'yes';
      show();
      const options = { type: 'question', title: `Turn on App Link and link with ${who.name}?`, message: `Turn on App Link and link with ${who.name}?`,
        detail: `${who.name} is linking the Recon Towers apps, and App Link is off in RT Author Desk. Turning it on lets the two see each other and say what they are doing. RT Author Desk does not share your books, sales, royalties, accounts or logins over App Link, and you can turn it off again in Preferences.`,
        buttons: ['Turn on and link', 'Not now'], defaultId: 1, cancelId: 1, noLink: true };
      const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options);
      return response === 0;
    };
    const checkLinkAll = () => linking.startedByLinkAll(confirmTurnOn).catch((error) => console.error('[link all]', error.message));
    checkLinkAll();
    app.on('second-instance', checkLinkAll);
    // Connect Claude (claude/index.js): off until the author turns it on, read only, and never the made-up catalog.
    const claude = new Claude({
      dir: path.join(app.getPath('userData'), 'claude'), library: () => (sample ? null : real?.library ?? null), spawn: require('node:child_process').spawn,
      desktopFiles: () => desktopFiles({ home: app.getPath('home') }), findCode: () => findClaudeCode({ home: app.getPath('home') }),
    });
    claude.apply().catch((error) => console.error('[claude]', error.message));
    app.on('will-quit', () => claude.close());
    const askClaude = async (work) => {
      try {
        return { ok: true, value: await work() };
      } catch (error) {
        if (!(error instanceof ToolError)) console.error('[claude]', error.message);
        return { ok: false, message: error instanceof ToolError ? error.message : 'That could not be done, and Claude\u2019s settings were left as they were.' };
      }
    };
    ipcMain.handle('desk:claude', (event) => (fromApp(event) ? askClaude(() => claude.status()) : NOT_FROM_APP));
    ipcMain.handle('desk:claude-set', (event, changes) => (fromApp(event) ? askClaude(() => claude.set({ on: changes?.on, money: changes?.money })) : NOT_FROM_APP));
    ipcMain.handle('desk:claude-add', (event, target) => (fromApp(event) ? askClaude(() => claude.add(target)) : NOT_FROM_APP));
    ipcMain.handle('desk:claude-remove', (event) => (fromApp(event) ? askClaude(() => claude.remove()) : NOT_FROM_APP));
    ipcMain.handle('desk:app-link', (event) => (fromApp(event) ? linking.status() : null));
    ipcMain.handle('desk:app-link-remove', async (event, id) => (fromApp(event) ? linking.remove(id) : null));
    app.on('will-quit', () => { linking.stop(); });
    // The suite's list of themes. The window builds its choices from it, and can't read the file itself: its page may fetch nothing.
    ipcMain.handle('desk:themes', (event) => (fromApp(event) ? { ...THEME_LIST, looks: LOOK_LIST, fonts: FONT_LIST, notice: settings.takeNotice() } : null));
    // The fonts a person adds (v0.7.0): plain files in one folder inside this app's own data folder, never uploaded. The folder code is the suite's
    // (shared/theme/fonts-folder.mjs) and checks every file again, so the page is not trusted. It is a module, so it is loaded when first needed.
    let fontFolder = null;
    const fonts = () => {
      fontFolder ??= import('../renderer/shared/theme/fonts-folder.mjs').then(({ createFolderStorage }) => createFolderStorage(path.join(app.getPath('userData'), 'fonts')));
      return fontFolder;
    };
    ipcMain.handle('desk:fonts-list', async (event) => (fromApp(event) ? (await fonts()).list() : []));
    ipcMain.handle('desk:fonts-read', async (event, id) => (fromApp(event) ? (await fonts()).read(id) : null));
    ipcMain.handle('desk:fonts-write', async (event, meta, bytes) => (fromApp(event) ? (await fonts()).write(meta, new Uint8Array(bytes)) : null));
    ipcMain.handle('desk:fonts-remove', async (event, id) => (fromApp(event) ? (await fonts()).remove(id) : null));
    ipcMain.handle('desk:save-settings', async (event, changes) => {
      if (!fromApp(event)) return null;
      settings.saveFromWindow(changes);
      if (changes && typeof changes === 'object' && 'appLink' in changes) await applyLink(); // the switch in Preferences
      rebuildMenu(); // so the checked theme in the View menu is the one just chosen
      return settings.values;
    });

    // Backups: to a folder chosen here, on a schedule once one is, and restored from a file chosen here. A restore swaps the library
    // for the backup (the old one is kept to one side) and starts the app again, so nothing is half one and half the other.
    const backups = new BackupSchedule({ getLibrary: () => real?.library, settings, stateFile: path.join(app.getPath('userData'), 'backups.json'), version: app.getVersion() });
    const friendly = (error) => {
      if (error instanceof BackupError) return { ok: false, message: error.message };
      console.error('[backups]', error);
      return { ok: false, message: 'Something went wrong with the backup, and nothing was changed.' };
    };
    ipcMain.handle('desk:backup-status', (event) => (fromApp(event) ? { ok: true, value: { ...backups.status(), folder: settings.values.backupFolder } } : NOT_FROM_APP));
    ipcMain.handle('desk:choose-backup-folder', async (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      const choice = await chooseFile('backupFolder', { title: 'Choose a folder for your backups', properties: ['openDirectory', 'createDirectory'] });
      if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: settings.values };
      return { ok: true, value: settings.save({ backupFolder: choice.filePaths[0] }) };
    });
    ipcMain.handle('desk:backup-now', (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (sample) return { ok: false, message: 'This is a made-up catalog. Leave it before backing up your own library.' };
      try {
        const done = backups.run();
        return { ok: true, value: { file: path.basename(done.file), bytes: done.bytes } };
      } catch (error) {
        return friendly(error);
      }
    });
    // Everything out, as JSON and CSV and the original reports, into a new folder inside one the person chooses.
    ipcMain.handle('desk:export-all', async (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (sample) return { ok: false, message: 'This is a made-up catalog. Leave it before exporting your own library.' };
      if (!real) return { ok: false, message: 'Your library is not open.' };
      const choice = await chooseFile('exportFolder', { title: 'Choose where to put the export', properties: ['openDirectory', 'createDirectory'] });
      if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
      try {
        const done = exportAll(real.library, choice.filePaths[0], { version: app.getVersion() });
        if (!process.env.RTAD_TEST_FILES) shell.showItemInFolder(done.folder);
        return { ok: true, value: { folder: done.folder, counts: done.counts, reports: done.reports, files: done.files } };
      } catch (error) {
        if (error instanceof ExportError) return { ok: false, message: error.message };
        console.error('[export]', error);
        return { ok: false, message: 'The export could not be made, and nothing was changed.' };
      }
    });

    // The files each edition is uploaded with (#48). The path only ever comes from the file dialog here, never from the window.
    const mine = () => (sample ? { ok: false, message: 'This is a made-up catalog. Leave it first.' } : real ? null : { ok: false, message: 'Your library is not open.' });
    ipcMain.handle('desk:attach-file', async (event, editionId, kind, remove) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (mine()) return mine();
      const edition = real.library.get('editions', String(editionId));
      if (!edition || !Object.hasOwn(KINDS, kind)) return { ok: false, message: 'That edition is not in your library.' };
      const files = filesOf(edition);
      if (remove) delete files[kind];
      else {
        const choice = await chooseFile(`upload-${kind}`, { title: `Choose the ${KINDS[kind].toLowerCase()}`, properties: kind === 'audio' && process.platform === 'darwin' ? ['openFile', 'openDirectory'] : ['openFile'] });
        if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
        files[kind] = choice.filePaths[0];
      }
      real.library.put('editions', { id: edition.id, upload_files: JSON.stringify(files) });
      return { ok: true, value: true };
    });
    ipcMain.handle('desk:receipt', async (event, costId, action) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (mine()) return mine();
      const cost = real.library.get('costs', String(costId));
      if (!cost) return { ok: false, message: 'That isn\'t in your list of costs.' };
      // "Show" opens the folder the file is in and never the file itself, which could be anything.
      if (action === 'show') {
        if (!cost.receipt || !fs.existsSync(cost.receipt)) return { ok: false, message: 'That file isn\'t where it was. Attach it again.' };
        shell.showItemInFolder(cost.receipt);
        return { ok: true, value: null };
      }
      let receipt = '';
      if (action !== 'remove') {
        const choice = await chooseFile('receipt', { title: 'Choose the receipt', properties: ['openFile'] });
        if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
        receipt = choice.filePaths[0];
      }
      real.library.put('costs', { id: cost.id, receipt });
      return { ok: true, value: true };
    });
    ipcMain.handle('desk:year-end', async (event, year) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (mine()) return mine();
      if (!/^\d{4}$/.test(String(year))) return { ok: false, message: 'Choose a year first.' };
      const choice = await chooseFile('exportFolder', { title: 'Choose where to put the summary', properties: ['openDirectory', 'createDirectory'] });
      if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
      // A summary saved before is never written over.
      let file = path.join(choice.filePaths[0], `RT Author Desk ${year}.csv`);
      for (let n = 2; fs.existsSync(file); n += 1) file = path.join(choice.filePaths[0], `RT Author Desk ${year} (${n}).csv`);
      try {
        fs.writeFileSync(file, yearEndCsv(real.library, String(year)), { flag: 'wx' });
      } catch (error) {
        console.error('[year end]', error);
        return { ok: false, message: 'The file could not be written there.' };
      }
      if (!process.env.RTAD_TEST_FILES) shell.showItemInFolder(file);
      return { ok: true, value: path.basename(file) };
    });
    ipcMain.handle('desk:export-upload', async (event, bookId, storeId) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (mine()) return mine();
      const choice = await chooseFile('exportFolder', { title: 'Choose where to put the folder', properties: ['openDirectory', 'createDirectory'] });
      if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
      try {
        const done = exportForUpload(real.library, { bookId: String(bookId), storeId: String(storeId) }, choice.filePaths[0]);
        if (!process.env.RTAD_TEST_FILES) shell.showItemInFolder(done.folder);
        return { ok: true, value: done };
      } catch (error) {
        if (error instanceof UploadError) return { ok: false, message: error.message };
        console.error('[export for upload]', error);
        return { ok: false, message: 'The folder could not be made. Your library and your files are unchanged.' };
      }
    });

    // Choose a backup and see what is in it. Nothing is changed until the person confirms.
    let chosenBackup = null;
    ipcMain.handle('desk:pick-backup', async (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (sample) return { ok: false, message: 'Leave the made-up catalog first.' };
      const choice = await chooseFile('backupFile', { title: 'Choose a backup to restore', properties: ['openFile'], filters: [{ name: 'RT Author Desk backups', extensions: ['rtadbackup'] }], defaultPath: settings.values.backupFolder || undefined });
      if (choice.canceled || !choice.filePaths[0]) return { ok: true, value: null };
      try {
        const info = verifyBackup(choice.filePaths[0]);
        chosenBackup = choice.filePaths[0];
        return { ok: true, value: { name: path.basename(choice.filePaths[0]), createdAt: info.createdAt, version: info.version, holds: info.holds } };
      } catch (error) {
        return friendly(error);
      }
    });
    ipcMain.handle('desk:restore-backup', (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (!chosenBackup) return { ok: false, message: 'Choose a backup first.' };
      try {
        real?.library.close();
        real = null;
        backups.stop();
        restoreBackup({ userData: app.getPath('userData'), file: chosenBackup });
        chosenBackup = null;
        saveWindowState(app.getPath('userData'), window, screen);
        app.relaunch();
        app.exit(0);
        return { ok: true };
      } catch (error) {
        return friendly(error);
      }
    });
    setTimeout(() => backups.start(), 0);
    // Whatever has waited in the Trash for 30 days goes for good, when the app starts and once a day after that.
    const purgeTrash = () => { try { real?.api.trash.purge(); } catch (error) { console.error('[trash]', error.message); } };
    setTimeout(purgeTrash, 5000);
    setInterval(purgeTrash, 24 * 60 * 60 * 1000).unref();

    // Updates: restarting into a downloaded one, and opening the page for a build that can't replace itself.
    ipcMain.handle('desk:install-update', (event) => (fromApp(event) ? updater.installNow() : false));
    ipcMain.handle('desk:quick-calculator', (event, choice) => (fromApp(event) ? quickCalculator.run(['install', 'system', 'forget'].includes(choice) ? choice : undefined, {
      settings, shared: sharedFolder({ home: app.getPath('home'), packaged: app.isPackaged }),
      openExternal: (url) => (process.env.RTAD_TEST_FILES && !app.isPackaged ? null : shell.openExternal(url)),
    }) : null));
    // What's new after an update: this version's notes from the app's own CHANGELOG.md, once, or whenever Help asks.
    ipcMain.handle('desk:whats-new', (event, choice) => {
      if (!fromApp(event)) return null;
      let changelog = '';
      try { changelog = fs.readFileSync(path.join(app.getAppPath(), 'CHANGELOG.md'), 'utf8'); } catch { /* nothing to show */ }
      const { notes, remember } = due({ changelog, current: app.getVersion(), seen: settings.values.seenVersion, fresh: settings.fresh, onStart: choice?.onStart === true });
      if (remember) {
        try { settings.save({ seenVersion: remember }); } catch { /* shown again next time */ }
      }
      return { version: app.getVersion(), notes };
    });
    ipcMain.handle('desk:open-releases', (event) => {
      if (fromApp(event)) shell.openExternal(RELEASES_URL);
    });

    // A menu item names what the window should do, and the window does it. The menu is built again whenever the look changes, so the
    // checked items are right, and the commands in it are kept so Go to can run any of them by name.
    const send = (name, arg) => window?.webContents.send('desk:menu', name, arg);
    let commands = new Map();
    const changeSettings = (changes) => {
      const values = settings.save(changes);
      send('look', values);
      rebuildMenu();
      return values;
    };
    function rebuildMenu() {
      commands = buildMenu({
        send,
        settings: settings.values,
        version: app.getVersion(),
        update: updateNow(),
        actions: {
          about: () => send('about'),
          installUpdate: () => updater.installNow(),
          changeSettings,
          checkForUpdates: checkForUpdatesFromMenu,
          reportProblem: () => shell.openExternal(`${REPO_URL}/issues/new?template=bug_report.yml`),
        },
      });
    }
    rebuildMenu();
    menuAgain = rebuildMenu;
    ipcMain.handle('desk:about', (event) => (fromApp(event) ? { ok: true, value: aboutDetails() } : NOT_FROM_APP));
    // The details are put together here, so the window can't ask for anything else to be copied.
    ipcMain.handle('desk:copy-details', (event) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      const text = detailsText(aboutDetails());
      clipboard.writeText(text);
      return { ok: true, value: text };
    });
    // The listing kit's Copy buttons. It only ever writes to the clipboard, and only text the app's own window sends.
    ipcMain.handle('desk:copy-text', (event, text) => {
      if (!fromApp(event)) return NOT_FROM_APP;
      if (typeof text !== 'string' || text.length > 100_000) return { ok: false, message: 'That is too long to copy.' };
      clipboard.writeText(text);
      return { ok: true };
    });
    ipcMain.handle('desk:commands', (event) => (fromApp(event) ? commandList(commands) : []));
    ipcMain.handle('desk:run-command', (event, key) => (fromApp(event) ? runCommand(commands, key) : false));

    const place = windowPlace(app.getPath('userData'), screen.getAllDisplays());
    window = new BrowserWindow({
      ...place.bounds,
      minWidth: 720,
      minHeight: 480,
      title: 'RT Author Desk',
      backgroundColor: '#eef1f6',
      webPreferences: { preload: path.join(__dirname, 'preload.js'), ...WEB_PREFERENCES },
    });
    // Closing never loses work: the window is asked first, and a window with something typed asks the person (renderer/guard.js).
    createCloseGuard({ app, ipcMain, powerMonitor, onCancel: () => updater.cancelRestart() }).watch(window);
    window.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    if (place.maximized) window.maximize();
    window.on('close', (event) => { if (!event.defaultPrevented) saveWindowState(app.getPath('userData'), window, screen); });
    window.on('closed', () => {
      window = null;
    });
    updater.start();
  });

  app.on('window-all-closed', () => {
    leaveSample();
    real?.library.close();
    app.quit();
  });
}
