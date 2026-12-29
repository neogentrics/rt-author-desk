// Runs the tests with a temporary folder of their own and removes it when they end, whether they pass or fail, so test libraries
// don't pile up in the computer's temporary folder. Everything a test or the app it starts makes under os.tmpdir() lands inside it.
//   node scripts/run-tests.mjs "test/*.test.cjs"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Short, because a test that opens a local socket inside has a limit on how long the whole path may be.
const PREFIX = 'rtad-run-';
const STALE_MS = 24 * 60 * 60 * 1000;
const remove = (folder) => {
  try { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* the next run tries again */ }
};

// A run that was killed outright could not tidy up, so the next one does.
for (const name of fs.readdirSync(os.tmpdir())) {
  if (!name.startsWith(PREFIX)) continue;
  const folder = path.join(os.tmpdir(), name);
  try { if (Date.now() - fs.statSync(folder).mtimeMs > STALE_MS) remove(folder); } catch { /* gone already */ }
}

const own = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
const child = spawn(process.execPath, ['--test', ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, TMPDIR: own, TMP: own, TEMP: own } });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => {
  remove(own);
  process.exit(code ?? 1);
});
