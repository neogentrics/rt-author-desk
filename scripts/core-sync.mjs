// Takes the shared code module (neogentrics/recon-core) into this app at a tag. It is the same method as scripts/theme-sync.mjs, which holds
// the logic, with this app's settings: which pieces of recon-core, where they land and the lock that records them.
//
//   node scripts/core-sync.mjs v0.5.1            copy the shared files and write core.lock
//   node scripts/core-sync.mjs v0.5.1 --check    compare the copies here with that tag; writes nothing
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
  pieces: ['link-all'],            // Link all: the rules and the words for linking every Recon Towers app in one go. It has no Electron and no sockets.
  into: 'src/main/core',           // inside src/main/, which is what the installer packages
  lock: 'core.lock',
  script: 'scripts/core-sync.mjs',
};
export const { into: INTO, lock: LOCK } = CORE;

export const verifyCore = (root) => verify(root, CORE);
export const syncCore = (options) => sync({ ...options, module: CORE });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run(CORE);
