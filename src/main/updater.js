'use strict';
// Update checks against this project's GitHub Releases. The updater itself is the suite's, taken in from recon-core (src/main/core/updater, never
// edited here): installed Windows app and Linux AppImage download in the background and then offer "Restart to update"; the Mac app (not signed
// yet), the Windows portable build and the Linux .deb can't replace themselves, so they are told a new version exists and given the download page.
// What is this app's is here: where its releases are, its name on the request, the switch that turns updates off, the person's own "look for new
// versions by itself" setting, and that a test build (1.3.0-alpha.1) is offered test builds.
const electron = require('electron');
const { app } = electron;
const { Updater: SuiteUpdater, canSelfUpdate } = require('./core/updater/updater');
const { compareVersions } = require('./core/updater/version');

const OWNER = 'neogentrics';
const REPO = 'rt-author-desk';
const RELEASES_URL = `https://github.com/${OWNER}/${REPO}/releases`;

const isNewer = (version, current) => compareVersions(version, current) > 0;

class Updater extends SuiteUpdater {
  // `autoCheck()` is asked before each check that happens by itself (never before one the person asks for), so turning the setting off
  // takes effect at once and the app then contacts no one.
  constructor(onStatus, { autoCheck = () => true } = {}) {
    super(onStatus, {
      electron, // the Electron this file was loaded with
      owner: OWNER,
      repo: REPO,
      userAgent: 'RTAuthorDesk',
      appName: 'RT Author Desk',
      disableEnv: 'RTAD_DISABLE_UPDATES',
      // No channel is named here: with one, electron-updater accepts only a release whose test-build name matches it, so no release was ever
      // found (1.0.0 to 1.2.2). The file that describes a release is still latest.yml, as the publish settings in package.json say. The place
      // updates come from is fixed to this project's GitHub Releases; nothing in the environment or the command line can change it.
      configure: (autoUpdater) => {
        autoUpdater.allowPrerelease = app.getVersion().includes('-'); // a test build looks at test builds too; a release looks at releases only
        autoUpdater.allowDowngrade = false;
      },
    });
    this.autoCheck = autoCheck;
    this.begun = false;
  }

  start() {
    this.begun = app.isPackaged && !this.disabled();
    super.start();
  }

  // Not started (run from its source, or switched off): no one is asked, even by hand. Started, a check that happens by itself waits for the setting.
  check(options = {}) {
    if (!this.begun) return Promise.resolve({ state: 'off' });
    if (options.silent && !this.autoCheck()) return Promise.resolve({ state: 'off' });
    return super.check(options);
  }
}

module.exports = { RELEASES_URL, Updater, canSelfUpdate, compareVersions, isNewer };
