// Takes the shared code module (neogentrics/recon-core) into this app at a tag. It is the same method as scripts/theme-sync.mjs, which holds
// the logic, with this app's settings: which pieces of recon-core, where they land and the lock that records them.
//
//   node scripts/core-sync.mjs v0.7.0            copy the shared files and write core.lock
//   node scripts/core-sync.mjs v0.2.0 --page     the same for the pieces that run in the page (update-notice), into core-page.lock
//   node scripts/core-sync.mjs v0.7.0 --check    compare the copies here with that tag; writes nothing
//   --source <url or folder>                     where to clone from (default: the GitHub repository)
//
// Only a person with access to recon-core needs to run this. The copies and core.lock are committed, so building and testing the app (and CI)
// never reach for the other repository: test/core.test.cjs recomputes the hashes from the files here and fails if one was edited, removed or
// added to. Never edit a file under src/main/core/. Change it in recon-core, tag it there, and run this with the new tag.
import { pathToFileURL } from 'node:url';
import { run, sync, verify } from './theme-sync.mjs';

/** The shared repository this app takes from: which of its folders, where they land, and the lock that records them. */
export const CORE = {
  repository: 'neogentrics/recon-core',
  pieces: ['link-all', 'updater', 'system-check', 'close-guard', 'whats-new-notes'], // Link all: the rules and the words for linking every Recon Towers app in one go (no Electron, no sockets). Updater: the suite's one updater; src/main/updater.js adds this app's settings.
  into: 'src/main/core',           // inside src/main/, which is what the installer packages
  lock: 'core.lock',
  script: 'scripts/core-sync.mjs',
};

/**
 * The same repository's pieces that run in the page, not in the program behind it: the update notice. They land with the page's own files and are
 * recorded in their own lock, at their own tag, so taking in a newer piece for one never moves the other. `--page` picks this one.
 */
export const PAGE = {
  repository: 'neogentrics/recon-core',
  pieces: ['update-notice', 'whats-new'], // What's new after an update, and the update card: bottom-centre, Restart to update / Later. Plain DOM and CSS, no imports.
  into: 'src/renderer/core',       // inside src/renderer/, which the installers take in; the window loads the files as they are
  lock: 'core-page.lock',
  script: 'scripts/core-sync.mjs --page',
};
export const { into: PAGE_INTO, lock: PAGE_LOCK } = PAGE;

export const verifyCore = (root) => verify(root, CORE);
export const verifyPage = (root) => verify(root, PAGE);
export const syncCore = (options) => sync({ ...options, module: CORE });
export const syncPage = (options) => sync({ ...options, module: PAGE });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // `node scripts/core-sync.mjs v0.2.0 --page` takes in the page's pieces; without `--page`, the program's.
  const page = process.argv.includes('--page');
  if (page) process.argv.splice(process.argv.indexOf('--page'), 1);
  run(page ? PAGE : CORE);
}
