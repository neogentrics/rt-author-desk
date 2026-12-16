'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const qc = require('../src/main/quick-calculator');
const { writeInstalled } = require('../src/main/installed');
const { Settings } = require('../src/main/settings');

function setup({ recon = null, starts = true, env = { PATH: '' }, platform = 'darwin' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quick-calc-'));
  const ran = [];
  const opened = [];
  const deps = {
    settings: new Settings(dir), shared: dir, platform, env, find: () => recon,
    openExternal: (url) => opened.push(url),
    launch: async (command) => { ran.push(command); return starts; },
  };
  return { dir, ran, opened, deps };
}

test('Recon Calculator opens when it is installed, with no question', async () => {
  const { ran, deps } = setup({ recon: '/Applications/Recon Calculator.app' });
  assert.deepEqual(await qc.run(undefined, deps), { opened: 'recon' });
  assert.deepEqual(ran, [['/usr/bin/open', ['/Applications/Recon Calculator.app']]]);
});

test('without it, the person is asked, and nothing is opened or remembered before they answer', async () => {
  const { ran, opened, deps } = setup();
  assert.deepEqual(await qc.run(undefined, deps), { ask: true });
  assert.deepEqual([ran, opened, deps.settings.values.calculatorChoice], [[], [], '']);
});

test('each answer is done and remembered, across a restart, and can be taken back', async () => {
  const { dir, ran, opened, deps } = setup();
  assert.deepEqual(await qc.run('system', deps), { opened: 'system' });
  assert.equal(new Settings(dir).values.calculatorChoice, 'system');
  assert.deepEqual(await qc.run(undefined, deps), { opened: 'system' });
  assert.deepEqual(ran, [['/usr/bin/open', ['-a', 'Calculator']], ['/usr/bin/open', ['-a', 'Calculator']]]);
  assert.deepEqual(await qc.run('forget', deps), { ask: true });
  assert.deepEqual(await qc.run('install', deps), { opened: 'page' });
  assert.deepEqual(opened, [qc.PAGE]);
  assert.equal(new Settings(dir).values.calculatorChoice, 'install');
});

test('once it is installed it wins over a remembered answer', async () => {
  const { deps } = setup();
  await qc.run('system', deps);
  assert.deepEqual(await qc.run(undefined, { ...deps, find: () => '/opt/x/recon-calculator' }), { opened: 'recon' });
});

test('a computer with no calculator says so', async () => {
  const { deps } = setup({ platform: 'linux' });
  assert.match((await qc.run('system', deps)).problem, /No calculator/);
});

test('the computer’s own calculator, on each system', () => {
  assert.deepEqual(qc.systemCommand({ platform: 'win32', env: { SystemRoot: 'D:\\Win' } }), ['D:\\Win\\System32\\calc.exe', []]);
  assert.deepEqual(qc.systemCommand({ platform: 'linux', env: { PATH: '.:/a:/b' }, exists: (f) => f === '/b/kcalc' }), ['/b/kcalc', []]);
  assert.equal(qc.systemCommand({ platform: 'linux', env: { PATH: '.' }, exists: () => true }), null);
});

test('it is found in the suite’s installed list, and only a program that looks like it', () => {
  const { dir } = setup();
  assert.equal(qc.findRecon(dir), null);
  const good = path.join(dir, 'recon-calculator');
  const bad = path.join(dir, 'something-else');
  for (const file of [good, bad]) fs.writeFileSync(file, '');
  writeInstalled(dir, { id: qc.ID, name: 'Recon Calculator', version: '1.0.0', launch: bad });
  assert.equal(qc.findRecon(dir), null);
  writeInstalled(dir, { id: qc.ID, name: 'Recon Calculator', version: '1.0.0', launch: good });
  assert.equal(qc.findRecon(dir), good);
});
