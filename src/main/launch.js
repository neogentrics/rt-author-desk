'use strict';
// Launch plans: dated tasks worked back from a release date. A task keeps only how many days before the release it is due, so
// moving the date moves every task. Also the author's own rules for spacing releases, and what is holding a launch up.
const { CatalogError } = require('./catalog');
const { KNOWN_LIMITS, STARTER_PLAN, TASK_KINDS } = require('../shared/launch');
const { addDays, daysBetween, isRealDate } = require('../shared/dates');

const SOON_DAYS = 14;
const label = (kind) => TASK_KINDS.find(([key]) => key === kind)?.[1] ?? 'Something else';
const rank = (kind) => TASK_KINDS.findIndex(([key]) => key === kind);

class Launches {
  constructor(library) {
    this.library = library;
  }

  #need(table, id, message) {
    const row = id ? this.library.get(table, id) : null;
    if (!row) throw new CatalogError(message);
    return row;
  }

  // One launch for each book. Starting one puts the author's own template on it, or the starter plan if they have none.
  save(fields, { today } = {}) {
    const existing = fields.id === undefined ? null : this.#need('launches', fields.id, "That launch isn't in your list.");
    const record = existing ? { id: existing.id } : {};
    if (!existing) {
      this.#need('books', fields.book_id, 'Which book is being launched? Choose one.');
      if (this.library.list('launches').some((l) => l.book_id === fields.book_id)) throw new CatalogError('That book already has a launch plan.');
      record.book_id = fields.book_id;
    }
    if (!existing || 'release_on' in fields) {
      const day = fields.release_on;
      if (!isRealDate(day)) throw new CatalogError(`"${day ?? ''}" is not a real date. Write it as year-month-day, such as 2027-03-14.`);
      record.release_on = day;
    }
    if ('notes' in fields) record.notes = String(fields.notes ?? '').trim();
    return this.library.db.transaction(() => {
      const saved = this.library.put('launches', record);
      if (!existing) {
        const own = this.#tasks(null);
        for (const [position, item] of (own.length ? own : STARTER_PLAN).entries()) {
          this.library.put('launch_tasks', { launch_id: saved.id, title: item.title, kind: item.kind, days_before: item.days_before, position });
        }
      }
      return saved;
    })();
  }

  #tasks(launchId) {
    return this.library.list('launch_tasks').filter((t) => (t.launch_id ?? null) === launchId).sort((a, b) => b.days_before - a.days_before || a.position - b.position);
  }

  // A task may be typed with a date instead of a number of days; it is kept as days, so that it still moves with the release.
  saveTask(fields, { today } = {}) {
    const existing = fields.id === undefined ? null : this.#need('launch_tasks', fields.id, "That task isn't on the plan.");
    const record = existing ? { id: existing.id } : {};
    const launch = this.#need('launches', existing ? existing.launch_id : fields.launch_id, "That launch isn't in your list.");
    if (!existing) record.launch_id = launch.id;
    if (!existing || 'title' in fields) {
      record.title = String(fields.title ?? '').trim();
      if (!record.title) throw new CatalogError('A task needs a few words saying what it is.');
    }
    if (!existing || 'kind' in fields) {
      const kind = fields.kind || 'other';
      if (rank(kind) < 0) throw new CatalogError(`"${kind}" is not a kind of task.`);
      record.kind = kind;
    }
    if ('due_on' in fields || !existing) {
      const day = fields.due_on;
      if (!isRealDate(day)) throw new CatalogError('When is it due? Choose a date.');
      record.days_before = daysBetween(day, launch.release_on);
    }
    if ('done' in fields) record.done_on = fields.done ? today ?? null : null;
    if (!existing) record.position = 1 + Math.max(0, ...this.#tasks(launch.id).map((t) => t.position));
    return this.library.put('launch_tasks', record);
  }

  // Keeps this plan's tasks as the one new launches start from.
  keepAsTemplate(launchId) {
    const tasks = this.#tasks(this.#need('launches', launchId, "That launch isn't in your list.").id);
    if (!tasks.length) throw new CatalogError('This plan has no tasks to keep.');
    this.library.db.transaction(() => {
      for (const old of this.#tasks(null)) this.library.remove('launch_tasks', old.id);
      for (const [position, t] of tasks.entries()) this.library.put('launch_tasks', { title: t.title, kind: t.kind, days_before: t.days_before, position });
    })();
    return tasks.length;
  }

  rules() {
    const row = this.library.list('launch_rules')[0];
    return { id: row?.id, series_gap_days: row?.series_gap_days ?? null, any_gap_days: row?.any_gap_days ?? null };
  }

  saveRules(fields) {
    const { id } = this.rules();
    const days = (key) => {
      const text = String(fields[key] ?? '').trim();
      if (!text) return null;
      const n = Number(text);
      if (!Number.isInteger(n) || n < 1 || n > 3650) throw new CatalogError('Write a number of days between 1 and 3650, or leave it empty.');
      return n;
    };
    return this.library.put('launch_rules', { ...(id ? { id } : {}), series_gap_days: days('series_gap_days'), any_gap_days: days('any_gap_days') });
  }

  // Every date a book comes out: its launch plan's, or else its earliest edition's.
  #releaseDays() {
    const days = new Map();
    for (const e of this.library.list('editions')) {
      if (e.release_date && (!days.has(e.book_id) || e.release_date < days.get(e.book_id))) days.set(e.book_id, e.release_date);
    }
    for (const l of this.library.list('launches')) days.set(l.book_id, l.release_on);
    return days;
  }

  #spacing(launch, books, days) {
    const rules = this.rules();
    const mine = books.get(launch.book_id);
    const out = [];
    for (const [id, day] of days) {
      const other = books.get(id);
      if (!other || id === launch.book_id) continue;
      const apart = Math.abs(daysBetween(day, launch.release_on));
      const sameSeries = mine?.series_id && other.series_id === mine.series_id;
      const gap = sameSeries && rules.series_gap_days ? rules.series_gap_days : rules.any_gap_days;
      if (gap && apart < gap) out.push(`${apart} day${apart === 1 ? '' : 's'} from "${other.title || 'Untitled'}"${sameSeries ? ' in the same series' : ''}; your rule asks for ${gap}.`);
    }
    return out;
  }

  list({ today } = {}) {
    const books = new Map(this.library.list('books').map((b) => [b.id, b]));
    const days = this.#releaseDays();
    return this.library.list('launches').filter((l) => books.has(l.book_id)).map((launch) => {
      const tasks = this.#tasks(launch.id).map((t) => {
        const due = addDays(launch.release_on, -t.days_before);
        return { ...t, due_on: due, days: daysBetween(today, due), done: Boolean(t.done_on), kind_label: label(t.kind) };
      });
      return {
        ...launch,
        title: books.get(launch.book_id).title || 'Untitled',
        days: daysBetween(today, launch.release_on),
        tasks,
        left: tasks.filter((t) => !t.done).length,
        warnings: this.#spacing(launch, books, days),
      };
    }).sort((a, b) => Number(a.days < 0) - Number(b.days < 0) || a.release_on.localeCompare(b.release_on));
  }

  // What is holding up a launch still to come (or out in the last month): tasks late or due within a fortnight, covers first.
  blocking({ today } = {}) {
    return this.list({ today }).filter((l) => l.days >= -30)
      .flatMap((l) => l.tasks.filter((t) => !t.done && t.days <= SOON_DAYS).map((t) => ({ book_id: l.book_id, book: l.title, title: t.title, kind: t.kind, kind_label: t.kind_label, date: t.due_on, days: t.days })))
      .sort((a, b) => rank(a.kind) - rank(b.kind) || a.date.localeCompare(b.date) || a.book.localeCompare(b.book));
  }

  knownLimits(storeName) {
    return KNOWN_LIMITS.find((k) => k.name.test(storeName)) ?? {};
  }
}

module.exports = { Launches, SOON_DAYS };
