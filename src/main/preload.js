'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  info: () => ipcRenderer.invoke('desk:info'),
  call: (name, args) => ipcRenderer.invoke('desk:call', name, args),
  settings: () => ipcRenderer.invoke('desk:settings'),
  themes: () => ipcRenderer.invoke('desk:themes'),
  // The fonts a person adds: kept as plain files in the app's own data folder, never uploaded (see main.js).
  fontsList: () => ipcRenderer.invoke('desk:fonts-list'),
  fontsRead: (id) => ipcRenderer.invoke('desk:fonts-read', id),
  fontsWrite: (meta, bytes) => ipcRenderer.invoke('desk:fonts-write', meta, bytes),
  fontsRemove: (id) => ipcRenderer.invoke('desk:fonts-remove', id),
  saveSettings: (changes) => ipcRenderer.invoke('desk:save-settings', changes),
  // App Link, as Preferences shows it: whether it is on, and which apps are linked (never their keys). Removing a link is the person's.
  appLink: () => ipcRenderer.invoke('desk:app-link'),
  claude: () => ipcRenderer.invoke('desk:claude'),
  setClaude: (changes) => ipcRenderer.invoke('desk:claude-set', changes),
  addToClaude: (target) => ipcRenderer.invoke('desk:claude-add', target),
  removeFromClaude: () => ipcRenderer.invoke('desk:claude-remove'),
  removeAppLink: (id) => ipcRenderer.invoke('desk:app-link-remove', id),
  // Closing never loses work: the app asks the window before it closes, and the window says whether something typed is not saved yet.
  onCloseSave: (save) => {
    if (typeof save !== 'function') return;
    ipcRenderer.on('close-guard:save', async (_event, id) => {
      let ok = false;
      try { ok = await save(); } finally { ipcRenderer.send('close-guard:saved', { id, ok }); }
    });
  },
  reportUnsaved: (pending) => ipcRenderer.send('close-guard:state', { pending: Boolean(pending) }),
  // The menu bar tells the window what to do by name. The listener never sees the event itself.
  // It hands back nothing, so the page never holds the channel it listens on.
  onMenu: (listener) => {
    if (typeof listener === 'function') ipcRenderer.on('desk:menu', (_event, name, arg) => listener(name, arg));
  },
  // Every command in the menus, so Go to can list them and run one by name.
  commands: () => ipcRenderer.invoke('desk:commands'),
  runCommand: (key) => ipcRenderer.invoke('desk:run-command', key),
  about: () => ipcRenderer.invoke('desk:about'),
  copyDetails: () => ipcRenderer.invoke('desk:copy-details'),
  copyText: (text) => ipcRenderer.invoke('desk:copy-text', text),
  startSample: () => ipcRenderer.invoke('desk:start-sample'),
  leaveSample: () => ipcRenderer.invoke('desk:leave-sample'),
  installUpdate: () => ipcRenderer.invoke('desk:install-update'),
  openReleases: () => ipcRenderer.invoke('desk:open-releases'),
  whatsNew: (choice) => ipcRenderer.invoke('desk:whats-new', choice),
  quickCalculator: (choice) => ipcRenderer.invoke('desk:quick-calculator', choice),
  backupStatus: () => ipcRenderer.invoke('desk:backup-status'),
  chooseBackupFolder: () => ipcRenderer.invoke('desk:choose-backup-folder'),
  backupNow: () => ipcRenderer.invoke('desk:backup-now'),
  pickBackup: () => ipcRenderer.invoke('desk:pick-backup'),
  restoreBackup: () => ipcRenderer.invoke('desk:restore-backup'),
  exportAll: () => ipcRenderer.invoke('desk:export-all'),
  attachFile: (editionId, kind, remove) => ipcRenderer.invoke('desk:attach-file', editionId, kind, remove),
  receipt: (costId, action) => ipcRenderer.invoke('desk:receipt', costId, action),
  saveYearEnd: (year) => ipcRenderer.invoke('desk:year-end', year),
  exportUpload: (bookId, storeId) => ipcRenderer.invoke('desk:export-upload', bookId, storeId),
  pickBooksFile: () => ipcRenderer.invoke('desk:pick-books-file'),
  pickSalesFile: () => ipcRenderer.invoke('desk:pick-sales-file'),
  pickReport: () => ipcRenderer.invoke('desk:pick-report'),
  pickColumnsFile: () => ipcRenderer.invoke('desk:pick-columns-file'),
  pickTableFile: () => ipcRenderer.invoke('desk:pick-table-file'),
});
