'use strict';
// How this person likes the app to look. It lives beside the library, not inside it, so the look is right before anything is
// unlocked and survives a library being replaced. Copied from RT Story Tracker's way of doing it.
const fs = require('node:fs');
const path = require('node:path');
const { mergeBrand } = require('../shared/brand');
const { DEFAULT_SETTINGS, cleanSettings, migrateSettings, replacedNotice, themeNamed } = require('../shared/themes');
const { writeFileSafely } = require('./storage/keys');

class Settings {
  constructor(root) {
    this.file = path.join(root, 'settings.json');
    this.fresh = !fs.existsSync(this.file); // a first run, not an update
    const saved = this.read();
    const current = migrateSettings(saved);
    this.values = cleanSettings(current);
    this.notice = replacedNotice(saved.theme); // said once: the file is rewritten now with the new name
    // A file an older version wrote is rewritten at once, so its theme names are changed one time only. If it can't be written now, it is
    // changed the same way next time, and the next save writes it.
    if (current !== saved || this.notice) {
      try { this.write(); } catch { /* the look is still right for now */ }
    }
  }

  write() {
    writeFileSafely(this.file, `${JSON.stringify(this.values, null, 2)}\n`);
  }

  read() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return {};
    }
  }

  // Anything the window sends is checked one setting at a time. A value that makes no sense is ignored, and the setting keeps
  // what it had, so a bad request can't reach the file or undo a choice.
  save(changes) {
    const next = { ...this.values };
    for (const [key, raw] of Object.entries(changes && typeof changes === 'object' ? changes : {})) {
      if (!Object.hasOwn(DEFAULT_SETTINGS, key)) continue;
      if (key === 'brand') {
        // Your own colours change one at a time, so a change that names only one leaves the others as they were.
        next.brand = mergeBrand(next.brand, raw);
        continue;
      }
      const cleaned = cleanSettings({ [key]: raw })[key];
      if (cleaned !== DEFAULT_SETTINGS[key] || String(raw) === String(DEFAULT_SETTINGS[key])) next[key] = cleaned;
    }
    // A theme chosen by itself means exactly that one, light or dark as it is. A mode sent with it is what decides otherwise.
    if (changes && Object.hasOwn(changes, 'theme') && !Object.hasOwn(changes, 'themeMode')) {
      const chosen = themeNamed(changes.theme);
      if (changes.theme === 'system') next.themeMode = 'auto';
      else if (chosen) next.themeMode = chosen.tone;
    }
    this.values = cleanSettings(next);
    this.write();
    return this.values;
  }
}

// The sentence about a replaced theme, handed over once.
Settings.prototype.takeNotice = function takeNotice() {
  const { notice } = this;
  this.notice = '';
  return notice;
};

// What the window may change by itself. The backup folder is chosen in the app's own folder dialog, never by a request from the page.
Settings.prototype.saveFromWindow = function saveFromWindow(changes) {
  const { backupFolder, seenVersion, ...allowed } = changes && typeof changes === 'object' ? changes : {};
  return this.save(allowed);
};

module.exports = { Settings };
