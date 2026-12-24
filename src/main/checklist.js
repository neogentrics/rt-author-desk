'use strict';
// The business checklist: the jobs of setting up and running a publishing business, when each is due, what it costs and what it
// is waiting for.
const { CatalogError } = require('./catalog');
const { readCost } = require('./cost');
const { CLOSED, JOB_STATUSES, PHASES, TEMPLATE } = require('../shared/checklist');
const { daysBetween, isRealDate } = require('../shared/dates');
const { add, format, money, toDecimalString, zero } = require('../shared/money');

const REMIND_DAYS = 14;
const label = (list, key) => list.find(([value]) => value === key)?.[1] ?? '';
const rank = (list, key) => list.findIndex(([value]) => value === key);
const waitsOf = (job) => JSON.parse(job.waits_on || '[]');

class Checklist {
  constructor(library) {
    this.library = library;
  }

  save(fields, { today } = {}) {
    const existing = fields.id === undefined ? null : this.library.get('jobs', fields.id);
    if (fields.id !== undefined && !existing) throw new CatalogError("That job isn't on your checklist.");
    const record = existing ? { id: existing.id } : {};
    if (!existing || 'title' in fields) {
      record.title = String(fields.title ?? '').trim();
      if (!record.title) throw new CatalogError('A job needs a few words saying what it is.');
    }
    if ('notes' in fields) record.notes = String(fields.notes ?? '').trim();
    const choose = (key, list, fallback, what) => {
      if (!(key in fields)) return;
      const value = fields[key] || fallback;
      if (!list.some(([known]) => known === value)) throw new CatalogError(`"${value}" is not ${what}.`);
      record[key] = value;
    };
    choose('phase', PHASES, 'other', 'a part of the checklist');
    choose('status', JOB_STATUSES, 'to-do', 'a status');
    if ('due_on' in fields) {
      if (fields.due_on && !isRealDate(fields.due_on)) throw new CatalogError(`"${fields.due_on}" is not a real date. Write it as year-month-day, such as 2027-03-14.`);
      record.due_on = fields.due_on || null;
    }
    if (record.status && record.status !== existing?.status) record.done_on = record.status === 'done' ? today ?? null : null;
    if ('waits_on' in fields) record.waits_on = JSON.stringify(this.#waits(fields.waits_on, existing?.id));
    if ('amount' in fields || 'currency' in fields) Object.assign(record, readCost(fields, existing));
    if (!existing) record.position = 1 + Math.max(0, ...this.library.list('jobs').map((job) => job.position));
    return this.library.put('jobs', record);
  }

  // What a job is to wait for. A job can't wait for itself, directly or by way of others: neither could ever be started.
  #waits(wanted, id) {
    const jobs = new Map(this.library.list('jobs').map((job) => [job.id, job]));
    const ids = [...new Set(Array.isArray(wanted) ? wanted : [])];
    for (const other of ids) if (!jobs.has(other)) throw new CatalogError("One of the jobs it is to wait for isn't on your checklist.");
    if (id) {
      const seen = new Set();
      const queue = [...ids];
      while (queue.length) {
        const next = queue.pop();
        if (next === id) throw new CatalogError('Those jobs would be waiting for each other, so none of them could ever be started.');
        if (seen.has(next) || !jobs.has(next)) continue;
        seen.add(next);
        queue.push(...waitsOf(jobs.get(next)));
      }
    }
    return ids;
  }

  // Every job in the order of the screen: by part, finished ones last, then the date it is due and the order it was added.
  list({ today, locale } = {}) {
    const all = this.library.list('jobs');
    const byId = new Map(all.map((job) => [job.id, job]));
    return all.map((job) => {
      const cost = job.cost == null ? null : money(BigInt(job.cost), job.currency);
      const closed = CLOSED.includes(job.status);
      const waits = waitsOf(job);
      // A job that was removed is passed over here and kept on record, so bringing it back from the Trash brings back the wait.
      const waitingFor = closed ? [] : waits.map((id) => byId.get(id)).filter((other) => other && !CLOSED.includes(other.status)).map((other) => other.title);
      const days = job.due_on && !closed ? daysBetween(today, job.due_on) : null;
      return {
        ...job,
        waits_on: waits.filter((id) => byId.has(id)),
        waiting_for: waitingFor,
        closed,
        status_label: label(JOB_STATUSES, job.status),
        amount: cost ? toDecimalString(cost) : '',
        cost_shown: cost ? format(cost, locale) : null,
        due: days === null ? null : { days, soon: days <= REMIND_DAYS },
      };
    }).sort((a, b) => rank(PHASES, a.phase) - rank(PHASES, b.phase) || Number(a.closed) - Number(b.closed)
      || (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') || a.position - b.position || a.title.localeCompare(b.title));
  }

  // What the jobs cost, one total for each currency: what is still ahead, and what the finished ones came to.
  totals({ locale } = {}) {
    const sums = { ahead: new Map(), paid: new Map() };
    for (const job of this.library.list('jobs')) {
      if (job.cost == null || job.status === 'not-needed') continue;
      const into = job.status === 'done' ? sums.paid : sums.ahead;
      into.set(job.currency, add(into.get(job.currency) ?? zero(job.currency), money(BigInt(job.cost), job.currency)));
    }
    const shown = (map) => [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, sum]) => format(sum, locale));
    return { ahead: shown(sums.ahead), paid: shown(sums.paid) };
  }

  // What the Desk reminds you of: open jobs due in the next 14 days, and ones whose date has passed.
  due({ today, locale } = {}) {
    return this.list({ today, locale }).filter((job) => job.due?.soon)
      .map((job) => ({ id: job.id, title: job.title, date: job.due_on, days: job.due.days, waiting_for: job.waiting_for }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  }

  // The starter jobs that aren't on the list yet, going by their words.
  missing() {
    const have = new Set(this.library.list('jobs').map((job) => job.title.toLowerCase()));
    return TEMPLATE.filter((item) => !have.has(item.title.toLowerCase()));
  }

  addTemplate() {
    const wanted = this.missing();
    this.library.db.transaction(() => {
      const ids = new Map(this.library.list('jobs').map((job) => [job.title.toLowerCase(), job.id]));
      const idOf = (key) => ids.get(TEMPLATE.find((item) => item.key === key).title.toLowerCase());
      for (const item of wanted) {
        const saved = this.save({ title: item.title, phase: item.phase, status: 'to-do', notes: item.notes ?? '' });
        ids.set(item.title.toLowerCase(), saved.id);
      }
      // Set afterwards, because a job may wait for one that comes later in the list.
      for (const item of wanted) {
        const waits = (item.after ?? []).map(idOf).filter(Boolean);
        if (waits.length) this.save({ id: ids.get(item.title.toLowerCase()), waits_on: waits });
      }
    })();
    return wanted.length;
  }
}

module.exports = { Checklist, REMIND_DAYS };
