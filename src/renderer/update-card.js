'use strict';
// The suite's update notice (core/update-notice, taken from recon-core by scripts/core-sync.mjs --page): a card at the bottom centre of the window,
// Restart to update or Open the download page, and Later. This is only this app's side of it: the words, and what each button does. The updater
// stays in the main process (updater.js) and only says what state it is in. Never edit the files under core/; change them in recon-core.
(() => {
  const { createUpdateNotice } = window.module.exports;
  delete window.module; // taken, so nothing after this sees a `module`

  const notice = createUpdateNotice({
    text: () => ({
      ready: 'Version {version} is ready to install.',
      available: 'Version {version} is available.',
      restart: 'Restart to update',
      download: 'Open the download page',
      later: 'Later',
      label: 'Update',
      dot: 'Update ready',
    }),
    onRestart: () => AD.updateCard.restart(),
    onDownload: () => AD.updateCard.download(),
    // The dot goes on Help while a version is put off. (This app's Help button is on the toolbar, and Help in the menu keeps Restart to Update.)
    dotTarget: () => document.getElementById('tb-help'),
  });

  // What the updater says: `{ state: 'ready' | 'available' | ..., version }`. Only those two show a card.
  // `restart` and `download` are what the two buttons do (the updater's own work is in the main process); they are here so the tests can see a click land.
  AD.updateCard = {
    update: (status) => notice.update(status),
    refresh: () => notice.refresh(),
    restart: () => window.desk.installUpdate(),
    download: () => window.desk.openReleases(),
  };
})();
