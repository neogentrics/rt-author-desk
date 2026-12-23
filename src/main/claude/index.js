'use strict';
// Connect Claude (#62): whether it is on, whether money is included, the private channel the helper uses, and adding it to Claude's apps. Claude
// can only read. It is off until the author turns it on, and it is Windows only in this version: elsewhere the helper would need this app's own
// program to run as plain Node, which is switched off here on purpose.
const fs = require('node:fs');
const path = require('node:path');
const { writeHelper } = require('./helper');
const { ConnectorServer } = require('./server');
const { addToCode, addToDesktop, inDesktop, removeFromCode, removeFromDesktop, serverEntry } = require('./setup');
const { createTools } = require('./tools');
const { ToolError, writeFileSafely } = require('./text');

const NOT_HERE = 'Connect Claude works on Windows in this version.';

class Claude {
  constructor({ dir, library, desktopFiles, findCode, spawn, platform = process.platform, now }) {
    Object.assign(this, { dir, desktopFiles, findCode, spawn, platform });
    this.file = path.join(dir, 'claude.json');
    let found = {};
    try { found = JSON.parse(fs.readFileSync(this.file, 'utf8')) ?? {}; } catch { /* nothing saved, or damaged: off */ }
    this.access = { on: found.on === true, money: found.money === true, code: found.code === true };
    this.startError = '';
    this.server = new ConnectorServer({ dir, handle: createTools({ library, access: this.access, now }) });
  }

  save() {
    fs.mkdirSync(this.dir, { recursive: true });
    writeFileSafely(this.file, `${JSON.stringify(this.access, null, 2)}\n`);
  }

  get supported() {
    return this.platform === 'win32';
  }

  // The channel follows the switch.
  async apply() {
    this.startError = '';
    if (!this.access.on || !this.supported) return this.server.stop();
    try {
      await writeHelper(this.dir);
      await this.server.start();
    } catch (error) {
      this.startError = `Connect Claude couldn\u2019t start. ${error.message}`;
    }
    return undefined;
  }

  status() {
    const files = this.supported ? this.desktopFiles() : [];
    return {
      supported: this.supported, why: this.supported ? '' : NOT_HERE, on: this.access.on, money: this.access.money, running: this.server.running, error: this.startError,
      desktop: { found: files.length > 0, added: inDesktop(files) },
      code: { found: this.supported && Boolean(this.findCode()), added: this.access.code },
    };
  }

  async set({ on, money } = {}) {
    if (on !== undefined) this.access.on = on === true && this.supported;
    if (money !== undefined) this.access.money = money === true;
    this.save();
    await this.apply();
    return this.status();
  }

  async add(target) {
    if (!this.supported) throw new ToolError(NOT_HERE);
    await writeHelper(this.dir);
    if (target === 'desktop') addToDesktop(this.desktopFiles(), serverEntry({ dir: this.dir }));
    else if (target === 'code') {
      await addToCode({ spawn: this.spawn, bin: this.findCode(), entry: serverEntry({ dir: this.dir }) });
      this.access.code = true;
      this.save();
    } else throw new ToolError('That isn\u2019t one of Claude\u2019s apps.');
    return this.status();
  }

  async remove() {
    removeFromDesktop(this.desktopFiles());
    if (this.access.code) {
      await removeFromCode({ spawn: this.spawn, bin: this.findCode() });
      this.access.code = false;
      this.save();
    }
    return this.status();
  }

  close() {
    this.server.stop();
  }
}

module.exports = { Claude, NOT_HERE };
