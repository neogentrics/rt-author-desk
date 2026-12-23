'use strict';
// The quick calculator: opens RT Calculator if it is on this computer (found through the suite's installed list, see
// installed.js). If it isn't, the window asks once: open its download page, or use the computer's own calculator. The answer is
// remembered in the settings, and RT Calculator still wins as soon as it is installed.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { readInstalled } = require('./installed');

const ID = 'recon-calculator';
const IDS = [ID, 'rt-calculator'];
const PAGE = 'https://github.com/neogentrics/rt-calculator/releases';
const LINUX = ['gnome-calculator', 'kcalc', 'galculator', 'mate-calculator', 'mate-calc', 'deepin-calculator', 'io.elementary.calculator', 'qalculate-gtk', 'qalculate-qt', 'speedcrunch', 'xcalc'];

// Where the calculator installs itself when nobody changes the folder, for a copy that hasn't listed itself with the suite.
function usualPlaces(platform, env) {
  if (platform === 'win32') return env.LOCALAPPDATA ? [path.win32.join(env.LOCALAPPDATA, 'Programs', 'RT Calculator', 'RT Calculator.exe')] : [];
  if (platform === 'darwin') return ['/Applications/RT Calculator.app'];
  return ['/opt/RT Calculator/rt-calculator'];
}

function findRecon(shared, { platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  // Any program could have left the file, so what it names has to look like the calculator before it is started.
  const found = readInstalled(shared).find((item) => IDS.includes(item.id) && /(recon|rt)[ ._-]?calculator/i.test(path.basename(item.launch)));
  return found ? found.launch : usualPlaces(platform, env).find((file) => exists(file)) ?? null;
}

function commandFor(launch, platform) {
  return platform === 'darwin' ? ['/usr/bin/open', [launch]] : [launch, []];
}

function systemCommand({ platform, env, exists = fs.existsSync }) {
  if (platform === 'win32') return [path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'calc.exe'), []];
  if (platform === 'darwin') return ['/usr/bin/open', ['-a', 'Calculator']];
  for (const name of LINUX) {
    for (const dir of String(env.PATH ?? '').split(':').filter((item) => path.posix.isAbsolute(item))) {
      const file = path.posix.join(dir, name);
      if (exists(file)) return [file, []];
    }
  }
  return null;
}

// True once the program has started. It is left to run by itself, and closing this app doesn't close it.
function start([file, args], env) {
  return new Promise((resolve) => {
    const { ELECTRON_RUN_AS_NODE, ...clean } = env;
    try {
      const child = spawn(file, args, { detached: true, stdio: 'ignore', env: clean });
      child.once('error', () => resolve(false));
      child.once('spawn', () => { child.unref(); resolve(true); });
    } catch {
      resolve(false);
    }
  });
}

// What a press of the button does. `choice` is the answer to the question, when this press is one.
async function run(choice, { settings, shared, openExternal, platform = process.platform, env = process.env, launch = start, find = findRecon }) {
  if (choice === 'install' || choice === 'system') settings.save({ calculatorChoice: choice });
  else if (choice === 'forget') { settings.save({ calculatorChoice: '' }); return { ask: true }; }
  const recon = find(shared, { platform, env });
  if (recon && !choice && await launch(commandFor(recon, platform), env)) return { opened: 'recon' };
  const answer = settings.values.calculatorChoice;
  if (answer === 'install') {
    await openExternal(PAGE);
    return { opened: 'page' };
  }
  if (answer === 'system') {
    const command = systemCommand({ platform, env });
    if (command && await launch(command, env)) return { opened: 'system' };
    return { problem: 'No calculator could be opened on this computer. You can get RT Calculator instead.' };
  }
  return { ask: true };
}

module.exports = { ID, LINUX, PAGE, commandFor, findRecon, run, systemCommand };
