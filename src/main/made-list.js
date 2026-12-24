'use strict';
// Finished books another app has sent word of, waiting for the person to accept them. This is its own small file and never the library:
// what arrives over App Link changes nothing until it is accepted (made-accept.js).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FILE = 'finished-books.json';
const MAX_WAITING = 50;

class MadeList {
  constructor(root) {
    this.file = path.join(root, FILE);
  }

  // `books` remembers which of your books another app's id turned out to be.
  read() {
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return { waiting: Array.isArray(saved?.waiting) ? saved.waiting : [], books: saved?.books && typeof saved.books === 'object' ? saved.books : {} };
    } catch {
      return { waiting: [], books: {} };
    }
  }

  write(data) {
    const temp = `${this.file}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(temp, JSON.stringify(data, null, 2), { flush: true });
    fs.renameSync(temp, this.file);
  }

  list() {
    return this.read().waiting;
  }

  // The same book in the same format sent again takes the place of the one waiting. False when the list is full.
  add(record) {
    const data = this.read();
    const others = data.waiting.filter((w) => !(w.book_id === record.book_id && w.format === record.format));
    if (others.length >= MAX_WAITING) return false;
    data.waiting = [...others, { ...record, id: crypto.randomUUID(), received: new Date().toISOString() }];
    this.write(data);
    return true;
  }

  get(id) {
    return this.list().find((w) => w.id === id) ?? null;
  }

  remove(id) {
    const data = this.read();
    data.waiting = data.waiting.filter((w) => w.id !== id);
    this.write(data);
  }

  bookFor(sourceId) {
    const { books } = this.read();
    return Object.hasOwn(books, sourceId) ? books[sourceId] : null;
  }

  remember(sourceId, bookId) {
    const data = this.read();
    data.books = { ...data.books, [sourceId]: bookId };
    this.write(data);
  }
}

module.exports = { MadeList, MAX_WAITING };
