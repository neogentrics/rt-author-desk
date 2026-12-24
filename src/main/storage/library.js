'use strict';
// The library: one encrypted database for everything in the business, as in docs/design/data-model.md.
// Its random key is kept in keys.json, locked by key slots (keys.js, shared with RT Story Tracker). Until a password is
// set, the app slot opens it, which keeps other programs out of the file but isn't secrecy: a password comes in v1.2.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { databaseInfo, migrate, openDatabase } = require('./database');
const { KEY_FILE, createKeys, openWithAppSlot } = require('./keys');
const { STEPS, TABLES } = require('./schema');

const DATABASE_FILE = 'library.db';
const REMOVAL_DAYS = 90;

// The records whose changes are kept with their values: a book and where it is sold. Money, accounts and people are not.
const HISTORIED = new Set(['books', 'editions', 'listings', 'prices']);

class Library {
  constructor(dir, { deviceId, now = () => new Date() } = {}) {
    this.dir = dir;
    this.now = now;
    this.deviceId = deviceId ?? crypto.randomUUID();
    this.db = null;
  }

  get file() {
    return path.join(this.dir, DATABASE_FILE);
  }

  // Makes the library the first time, then opens it.
  open() {
    fs.mkdirSync(this.dir, { recursive: true });
    let key;
    if (fs.existsSync(path.join(this.dir, KEY_FILE))) key = openWithAppSlot(this.dir);
    else {
      if (fs.existsSync(this.file)) throw new Error('The library has no key file, so it can\'t be opened.');
      key = createKeys(this.dir, crypto.randomUUID());
    }
    this.db = openDatabase(this.file, key);
    key.fill(0);
    this.migration = migrate(this.db, this.file, { steps: STEPS, now: this.now });
    this.db.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)').run('library_id', crypto.randomUUID());
    this.db.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)').run('created_at', this.now().toISOString());
    return this;
  }

  close() {
    this.db?.close();
    this.db = null;
  }

  // What was typed and not saved when the app last stopped without asking (renderer/drafts.js). Kept in the library itself, so it is as
  // private as the library is, and locked with it.
  drafts() {
    return this.db.prepare("SELECT value FROM meta WHERE key LIKE 'draft:%' ORDER BY key").all().map((row) => JSON.parse(row.value));
  }

  keepDraft(draft) {
    const value = JSON.stringify(draft);
    if (typeof draft?.key !== 'string' || value.length > 100_000) return false;
    this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(`draft:${draft.key}`, value);
    return true;
  }

  dropDraft(key) {
    this.db.prepare('DELETE FROM meta WHERE key = ?').run(`draft:${key}`);
    return true;
  }

  info() {
    const meta = Object.fromEntries(this.db.prepare('SELECT key, value FROM meta').all().map((row) => [row.key, row.value]));
    return { id: meta.library_id, createdAt: meta.created_at, step: this.db.pragma('user_version', { simple: true }), ...databaseInfo(this.db) };
  }

  static columns(table) {
    const columns = TABLES[table];
    if (!columns) throw new Error(`Unknown table: ${table}`);
    return columns;
  }

  // Says who is making the changes `work` makes, for the history: an import, another app, an undo. Nothing means the person.
  during(source, work) {
    const before = this.source;
    this.source = source;
    try {
      return work();
    } finally {
      this.source = before;
    }
  }

  // Adds a record, or changes the fields given. Every call is one logged change.
  put(table, record) {
    const allowed = Library.columns(table);
    const fields = Object.keys(record).filter((key) => key !== 'id');
    const unknown = fields.filter((key) => !allowed.includes(key));
    if (unknown.length) throw new Error(`Not a field of ${table}: ${unknown.join(', ')}`);
    const at = this.now().toISOString();
    const id = record.id ?? crypto.randomUUID();
    this.db.transaction(() => {
      const exists = this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
      let diff = null;
      if (HISTORIED.has(table)) {
        const next = pick(record, fields);
        diff = exists
          ? Object.fromEntries(fields.filter((key) => (exists[key] ?? null) !== next[key]).map((key) => [key, [exists[key] ?? null, next[key]]]))
          : { $new: next };
      }
      if (exists) {
        if (fields.length) {
          const sets = fields.map((key) => `${key} = @${key}`).join(', ');
          this.db.prepare(`UPDATE ${table} SET ${sets}, updated_at = @at, device_id = @device WHERE id = @id`)
            .run({ ...pick(record, fields), at, device: this.deviceId, id });
        }
      } else {
        const names = ['id', ...fields, 'created_at', 'updated_at', 'device_id'];
        this.db.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map((n) => `@${n}`).join(', ')})`)
          .run({ ...pick(record, fields), id, created_at: at, updated_at: at, device_id: this.deviceId });
        this.db.prepare('DELETE FROM removals WHERE record_table = ? AND record_id = ?').run(table, id);
      }
      this.#log(table, id, 'put', fields.join(','), at, diff);
    })();
    return this.get(table, id);
  }

  // Puts back a record exactly as it was, with its own id and its own dates, as the Trash does. The record's marker of removal goes.
  restoreRow(table, row) {
    const allowed = [...Library.columns(table), 'id', 'created_at', 'updated_at', 'device_id'];
    const names = Object.keys(row).filter((key) => allowed.includes(key));
    if (!names.includes('id')) throw new Error('A record to put back needs its id.');
    const at = this.now().toISOString();
    this.db.transaction(() => {
      this.db.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map((n) => `@${n}`).join(', ')})`).run(pick(row, names));
      this.db.prepare('DELETE FROM removals WHERE record_table = ? AND record_id = ?').run(table, row.id);
      this.#log(table, row.id, 'put', names.filter((n) => Library.columns(table).includes(n)).join(','), at, null);
    })();
    return this.get(table, row.id);
  }

  get(table, id) {
    Library.columns(table);
    return this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) ?? null;
  }

  list(table) {
    Library.columns(table);
    return this.db.prepare(`SELECT * FROM ${table} ORDER BY created_at, rowid`).all();
  }

  // A removal leaves a marker, so another computer learns the record is gone rather than sending it back.
  remove(table, id) {
    Library.columns(table);
    const at = this.now().toISOString();
    this.db.transaction(() => {
      // The history keeps what a removed record was, so it can still be told which book it belonged to.
      const was = HISTORIED.has(table) ? this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) : null;
      const { changes } = this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      if (!changes) return;
      this.db.prepare('INSERT OR REPLACE INTO removals (record_table, record_id, removed_at, device_id) VALUES (?, ?, ?, ?)')
        .run(table, id, at, this.deviceId);
      this.#log(table, id, 'remove', '', at, was ? { $was: was } : null);
    })();
  }

  #log(table, id, op, fields, at, diff) {
    this.db.prepare('INSERT INTO changes (record_table, record_id, op, fields, device_id, at, diff, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(table, id, op, fields, this.deviceId, at, diff ? JSON.stringify(diff) : null, this.source ?? '');
  }

  changesSince(seq) {
    return this.db.prepare('SELECT * FROM changes WHERE seq > ? ORDER BY seq').all(seq)
      .map((row) => ({ ...row, fields: row.fields ? row.fields.split(',') : [] }));
  }

  removals() {
    return this.db.prepare('SELECT * FROM removals ORDER BY removed_at').all();
  }

  // Markers older than 90 days are dropped. A computer that's been away longer than that syncs from a full copy.
  forgetOldRemovals() {
    const cutoff = new Date(this.now().getTime() - REMOVAL_DAYS * 86_400_000).toISOString();
    return this.db.prepare('DELETE FROM removals WHERE removed_at < ?').run(cutoff).changes;
  }
}

// SQLite has no true and false, so a checkbox's value is stored as 1 or 0.
function pick(record, fields) {
  return Object.fromEntries(fields.map((key) => {
    const value = record[key] ?? null;
    return [key, typeof value === 'boolean' ? Number(value) : value];
  }));
}

module.exports = { DATABASE_FILE, Library, REMOVAL_DAYS };
