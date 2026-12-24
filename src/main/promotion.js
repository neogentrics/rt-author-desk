'use strict';
// Campaigns, what they cost against what the books earned over the same dates, and how an audience grows. An ad report or a list
// of counts is read with the columns the person points out: nothing is guessed past the first suggestion, a cell that can't be read
// stops the whole file and names its row, and nothing is saved until the person says so.
const crypto = require('node:crypto');
const { CatalogError } = require('./catalog');
const { readCost } = require('./cost');
const { headingsOf, readDate, readNumber, readTable } = require('./reports/mapped');
const { CHANNELS, COUNT_FIELDS, MEASURES, SPEND_FIELDS } = require('../shared/promotion');
const { isRealDate } = require('../shared/dates');
const { format, money, parseMoney, toDecimalString } = require('../shared/money');

const MAX_FILE = 20 * 1024 * 1024;
const MAX_OPEN = 3;
const MAX_ROWS = 20000;
const MAX_COUNT = 1_000_000_000;
const label = (key) => CHANNELS.find(([value]) => value === key)?.[1] ?? 'Something else';
const plain = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const blank = (cells) => cells.every((cell) => String(cell ?? '').trim() === '');

function guess(fields, names) {
  const norm = names.map(plain);
  const used = new Set();
  return Object.fromEntries(fields.map((field) => {
    let at = norm.findIndex((h, i) => !used.has(i) && field.names.includes(h));
    if (at < 0) at = norm.findIndex((h, i) => !used.has(i) && field.names.some((n) => h.startsWith(`${n} `)));
    if (at >= 0) used.add(at);
    return [field.key, at < 0 ? null : at];
  }));
}

// A day, or a month when that is all a file says, is inside the campaign when any of it is.
const inside = (when, from, to) => (when.length === 7 ? when >= from.slice(0, 7) && (!to || when <= to.slice(0, 7)) : when >= from && (!to || when <= to));

class Promotion {
  constructor(library) {
    this.library = library;
    this.files = new Map();
  }

  #need(table, id, message) {
    const row = id ? this.library.get(table, id) : null;
    if (!row) throw new CatalogError(message);
    return row;
  }

  // ---- Campaigns. ----

  saveCampaign(fields) {
    const existing = fields.id === undefined ? null : this.#need('campaigns', fields.id, "That campaign isn't in your list.");
    const record = existing ? { id: existing.id } : {};
    if (!existing || 'name' in fields) {
      record.name = String(fields.name ?? '').trim();
      if (!record.name) throw new CatalogError('Give the campaign a name, so you know it again.');
    }
    if (!existing || 'channel' in fields) {
      const channel = fields.channel || 'ad';
      if (!CHANNELS.some(([key]) => key === channel)) throw new CatalogError(`"${channel}" is not a kind of campaign.`);
      record.channel = channel;
    }
    if (!existing || 'book_id' in fields) {
      const book = fields.book_id || null;
      if (book) this.#need('books', book, "That book isn't in your library.");
      record.book_id = book;
    }
    const day = (value) => {
      if (!isRealDate(value)) throw new CatalogError(`"${value ?? ''}" is not a real date. Write it as year-month-day, such as 2027-03-14.`);
      return value;
    };
    if (!existing || 'starts_on' in fields) record.starts_on = day(fields.starts_on);
    if ('ends_on' in fields) record.ends_on = fields.ends_on ? day(fields.ends_on) : null;
    const starts = record.starts_on ?? existing.starts_on;
    const ends = 'ends_on' in record ? record.ends_on : existing?.ends_on;
    if (ends && ends < starts) throw new CatalogError('The campaign ends before it starts. Check the two dates.');
    if (!existing || 'amount' in fields || 'currency' in fields) {
      const read = readCost(fields, existing && { cost: existing.amount, currency: existing.currency });
      Object.assign(record, { amount: read.cost, currency: read.currency });
    }
    if ('notes' in fields) record.notes = String(fields.notes ?? '').trim();
    return this.library.put('campaigns', record);
  }

  saveSpend(fields) {
    const existing = fields.id === undefined ? null : this.#need('ad_spend', fields.id, "That isn't in the campaign's spending.");
    const record = existing ? { id: existing.id } : {};
    if (!existing) record.campaign_id = this.#need('campaigns', fields.campaign_id, "That campaign isn't in your list.").id;
    if (!existing || 'spent_on' in fields) {
      if (!isRealDate(fields.spent_on)) throw new CatalogError('When was it spent? Choose a date.');
      record.spent_on = fields.spent_on;
    }
    if (!existing || 'amount' in fields || 'currency' in fields) {
      const read = readCost(fields, existing && { cost: existing.amount, currency: existing.currency });
      if (read.cost === null || read.cost === '0') throw new CatalogError('How much was spent? Write an amount above zero, such as 12.99.');
      Object.assign(record, { amount: read.cost, currency: read.currency });
    }
    return this.library.put('ad_spend', record);
  }

  campaigns({ today, locale } = {}) {
    const books = new Map(this.library.list('books').map((b) => [b.id, b.title || 'Untitled']));
    const editionBook = new Map(this.library.list('editions').map((e) => [e.id, e.book_id]));
    const lines = this.library.db.prepare('SELECT period, currency, royalty, edition_id FROM sale_lines').all();
    const direct = this.library.list('direct_sales');
    const spend = this.library.list('ad_spend');
    const shown = (minor, currency) => format(money(minor, currency), locale);
    const sums = (rows) => {
      const by = new Map();
      for (const [currency, minor] of rows) by.set(currency, (by.get(currency) ?? 0n) + minor);
      return [...by].sort(([a], [b]) => a.localeCompare(b));
    };

    return this.library.list('campaigns').map((campaign) => {
      const { starts_on: from, ends_on: to } = campaign;
      const until = to ?? (today >= from ? today : from);
      const mine = (edition) => !campaign.book_id || editionBook.get(edition) === campaign.book_id;
      const own = spend.filter((s) => s.campaign_id === campaign.id);
      const spent = sums(own.map((s) => [s.currency, BigInt(s.amount)]));
      const started = today >= from;
      const earned = !started ? [] : sums([
        ...lines.filter((l) => l.period >= from.slice(0, 7) && l.period <= until.slice(0, 7) && mine(l.edition_id)).map((l) => [l.currency, BigInt(l.royalty)]),
        ...direct.filter((s) => s.sold_on >= from && s.sold_on <= until && mine(s.edition_id)).map((s) => [s.currency, BigInt(s.amount)]),
      ]);
      const budget = campaign.amount == null ? null : { currency: campaign.currency, minor: BigInt(campaign.amount) };
      const against = budget ? (spent.find(([c]) => c === budget.currency)?.[1] ?? 0n) - budget.minor : null;
      // Spending, newest first. A file's rows are shown as one line, with a way to take the whole file out again.
      const typed = own.filter((s) => !s.file_name).map((s) => ({ id: s.id, spent_on: s.spent_on, amount_typed: toDecimalString(money(BigInt(s.amount), s.currency)), currency: s.currency, amount_shown: shown(BigInt(s.amount), s.currency) }))
        .sort((a, b) => b.spent_on.localeCompare(a.spent_on));
      const files = [...new Set(own.filter((s) => s.file_name).map((s) => s.file_name))].sort().map((name) => {
        const rows = own.filter((s) => s.file_name === name);
        const days = rows.map((s) => s.spent_on).sort();
        return { name, rows: rows.length, from: days[0], to: days.at(-1), amounts: sums(rows.map((s) => [s.currency, BigInt(s.amount)])).map(([c, m]) => shown(m, c)) };
      });
      const count = (key) => (own.some((s) => s[key] != null) ? own.reduce((a, s) => a + (s[key] ?? 0), 0) : null);
      return {
        ...campaign,
        channel_label: label(campaign.channel),
        for_label: campaign.book_id ? books.get(campaign.book_id) ?? 'A book no longer in your catalog' : 'All your books',
        state: today < from ? 'Coming up' : to && to < today ? 'Finished' : 'Running',
        budget_typed: budget ? toDecimalString(money(budget.minor, budget.currency)) : '',
        budget_shown: budget ? shown(budget.minor, budget.currency) : '',
        over_budget: against !== null && against > 0n ? shown(against, budget.currency) : '',
        spent: spent.map(([c, m]) => shown(m, c)),
        earned: earned.map(([c, m]) => shown(m, c)),
        months: started ? [from.slice(0, 7), until.slice(0, 7)] : null,
        clicks: count('clicks'),
        views: count('views'),
        typed,
        files,
      };
    }).sort((a, b) => b.starts_on.localeCompare(a.starts_on) || a.name.localeCompare(b.name));
  }

  // ---- Audience. ----

  saveCount(fields) {
    const existing = fields.id === undefined ? null : this.#need('audience_counts', fields.id, "That count isn't in your list.");
    const measure = String('measure' in fields || !existing ? fields.measure ?? '' : existing.measure).trim().slice(0, 80);
    if (!measure) throw new CatalogError('What is being counted? For example: Mailing list.');
    const day = 'counted_on' in fields || !existing ? fields.counted_on : existing.counted_on;
    if (!isRealDate(day) && !(existing && day === existing.counted_on)) throw new CatalogError('Which day is this the count for? Choose a date.');
    const total = 'total' in fields || !existing ? Number(String(fields.total ?? '').replace(/[\s,]/g, '') || NaN) : existing.total;
    if (!Number.isInteger(total) || total < 0 || total > MAX_COUNT) throw new CatalogError('Write the count as a whole number, such as 250.');
    // One count of a thing for a day: typing it again replaces it.
    const twin = this.library.list('audience_counts').find((c) => c.measure === measure && c.counted_on === day && c.id !== existing?.id);
    return this.library.db.transaction(() => {
      if (twin && existing) this.library.remove('audience_counts', twin.id);
      const id = existing?.id ?? twin?.id;
      return this.library.put('audience_counts', { ...(id ? { id } : {}), measure, counted_on: day, total });
    })();
  }

  audience() {
    const all = this.library.list('audience_counts');
    const measures = [...new Set(all.map((c) => c.measure))].sort((a, b) => a.localeCompare(b));
    return measures.map((measure) => {
      const counts = all.filter((c) => c.measure === measure).sort((a, b) => a.counted_on.localeCompare(b.counted_on));
      const last = counts.at(-1);
      const before = counts.at(-2);
      return { measure, counts, latest: last, change: before ? last.total - before.total : null, since: before?.counted_on ?? null };
    });
  }

  measureChoices() {
    return [...new Set([...this.library.list('audience_counts').map((c) => c.measure), ...MEASURES])];
  }

  // ---- Reading a file. ----

  open(buffer, fileName = '') {
    if (buffer.length > MAX_FILE) throw new CatalogError('That file is too big. Export a shorter range of dates.');
    let table;
    try {
      table = readTable(buffer, fileName);
    } catch (error) {
      if (error.name !== 'MappingError' && error.name !== 'WorkbookError') throw error;
      throw new CatalogError(`${error.message} Nothing was brought in.`);
    }
    const id = crypto.randomUUID();
    this.files.set(id, { fileName: String(fileName).slice(0, 200), table });
    while (this.files.size > MAX_OPEN) this.files.delete(this.files.keys().next().value);
    return { id, fileName: String(fileName).slice(0, 200), sheets: table.sheets.map((sheet) => this.#sheetView(sheet, null)) };
  }

  #sheetView(sheet, headerRow) {
    const head = headingsOf(sheet, headerRow);
    return { name: sheet.name, headerRow: head.number, headings: head.names, spend: guess(SPEND_FIELDS, head.names), counts: guess(COUNT_FIELDS, head.names) };
  }

  #sheet(id, name) {
    const open = this.files.get(id);
    if (!open) throw new CatalogError('That file is no longer open here. Choose it again.');
    const sheet = open.table.sheets.find((s) => s.name === name) ?? (open.table.sheets.length === 1 ? open.table.sheets[0] : null);
    if (!sheet) throw new CatalogError('Choose which sheet of the file to read.');
    return { sheet, fileName: open.fileName };
  }

  headingsAt({ id, sheet, headerRow } = {}) {
    return this.#sheetView(this.#sheet(id, sheet).sheet, headerRow);
  }

  // Every row under the headings, as { number, value(key) }, after checking that the needed columns were chosen.
  #rows(sheet, fields, mapping, headerRow) {
    const head = headingsOf(sheet, headerRow);
    if (head.index < 0) throw new CatalogError('There is nothing in that sheet.');
    const at = Object.fromEntries(fields.map((f) => {
      const i = mapping?.[f.key] === '' || mapping?.[f.key] == null ? null : Number(mapping[f.key]);
      return [f.key, Number.isInteger(i) && i >= 0 && i < head.names.length ? i : null];
    }));
    const missing = fields.filter((f) => f.required && at[f.key] === null).map((f) => f.label.toLowerCase());
    if (missing.length) throw new CatalogError(`Say which column holds ${missing.join(' and ')}.`);
    const rows = sheet.rows.slice(head.index + 1).filter((row) => !blank(row.cells));
    if (!rows.length) throw new CatalogError('There are no rows under the headings, so there is nothing to bring in.');
    if (rows.length > MAX_ROWS) throw new CatalogError('That file has too many rows. Export a shorter range of dates.');
    return { at, rows: rows.map((row) => ({ number: row.number, cells: row.cells, value: (key) => (at[key] === null ? '' : String(row.cells[at[key]] ?? '').trim()) })) };
  }

  #refuse(problems) {
    if (!problems.length) return;
    const first = problems.slice(0, 5).join('; ');
    throw new CatalogError(`${problems.length > 5 ? `${problems.length} rows could not be read. The first: ` : 'A row could not be read: '}${first}. Nothing was brought in. Check the columns, the date order and the number style.`);
  }

  // An ad report, into one campaign. With `save` false it only says what it would do.
  readSpend({ id, sheet, campaignId, mapping, options = {}, only = '' } = {}, { save = false, locale } = {}) {
    const campaign = this.#need('campaigns', campaignId, "That campaign isn't in your list.");
    const found = this.#sheet(id, sheet);
    const { at, rows } = this.#rows(found.sheet, SPEND_FIELDS, mapping, options.headerRow);
    const fixed = String(options.currency ?? '').trim().toUpperCase();
    if (at.currency === null && !fixed) throw new CatalogError('Say which column holds the currency, or which currency the whole file is in.');
    const wanted = plain(only);
    if (wanted && at.name === null) throw new CatalogError('To keep only one campaign from the report, say which column holds the campaign name.');
    const decimal = options.decimal === ',' ? ',' : '.';
    const order = options.dateOrder === 'day-first' ? 'day-first' : 'month-first';

    const known = new Set(this.library.list('ad_spend').map((s) => s.fingerprint).filter(Boolean));
    const seen = new Map();
    const problems = [];
    const add = [];
    const aside = { other: 0, outside: 0, already: 0, undated: 0 };
    for (const row of rows) {
      const dateText = row.value('date');
      // A total at the foot of a report has no date.
      if (!dateText || /^(?:grand )?totals?\b/i.test(dateText)) { aside.undated += 1; continue; }
      if (wanted && plain(row.value('name')) !== wanted) { aside.other += 1; continue; }
      const when = readDate(dateText, order);
      if (when.problem) { problems.push(`row ${row.number}: the date ${when.problem}`); continue; }
      if (!inside(when.date, campaign.starts_on, campaign.ends_on)) { aside.outside += 1; continue; }
      const currency = at.currency === null ? fixed : row.value('currency').toUpperCase();
      const number = readNumber(row.value('spend'), decimal);
      if (number.empty) { problems.push(`row ${row.number}: what was spent is empty`); continue; }
      if (number.problem) { problems.push(`row ${row.number}: what was spent isn't a number: "${row.value('spend')}"`); continue; }
      let amount;
      try {
        amount = parseMoney(number.text, currency);
      } catch {
        problems.push(`row ${row.number}: the currency "${currency}" isn't one this app knows`);
        continue;
      }
      if (amount.minor < 0n) { problems.push(`row ${row.number}: what was spent is below zero`); continue; }
      const whole = (key) => {
        if (at[key] === null) return null;
        const n = readNumber(row.value(key), decimal);
        if (n.empty) return null;
        const text = n.text?.replace(/\.0+$/, '');
        if (!text || !/^\d+$/.test(text)) { problems.push(`row ${row.number}: "${row.value(key)}" isn't a whole number`); return null; }
        return Number(text);
      };
      // The same row in a file read twice is the same row. Two rows alike within one file are both kept.
      const base = crypto.createHash('sha256').update(JSON.stringify(row.cells.map((cell) => String(cell ?? '').trim()))).digest('hex');
      const nth = seen.get(base) ?? 0;
      seen.set(base, nth + 1);
      const fingerprint = nth ? `${base}:${nth}` : base;
      const record = { campaign_id: campaign.id, spent_on: when.date, amount: amount.minor.toString(), currency, clicks: whole('clicks'), views: whole('views'), file_name: found.fileName || 'A report', fingerprint };
      if (known.has(fingerprint)) { aside.already += 1; continue; }
      add.push(record);
    }
    this.#refuse(problems);
    const by = new Map();
    for (const record of add) by.set(record.currency, (by.get(record.currency) ?? 0n) + BigInt(record.amount));
    if (save) {
      if (!add.length) throw new CatalogError('No row of this file is new spending for this campaign, so nothing was brought in.');
      this.library.db.transaction(() => { for (const record of add) this.library.put('ad_spend', record); })();
    }
    return { added: add.length, total: [...by].sort(([a], [b]) => a.localeCompare(b)).map(([c, m]) => format(money(m, c), locale)), aside, saved: save };
  }

  // A list of counts over time, for one measure.
  readCounts({ id, sheet, measure, mapping, options = {} } = {}, { save = false } = {}) {
    const name = String(measure ?? '').trim().slice(0, 80);
    if (!name) throw new CatalogError('Say what is being counted, such as Mailing list.');
    const found = this.#sheet(id, sheet);
    const { rows } = this.#rows(found.sheet, COUNT_FIELDS, mapping, options.headerRow);
    const decimal = options.decimal === ',' ? ',' : '.';
    const order = options.dateOrder === 'day-first' ? 'day-first' : 'month-first';
    const problems = [];
    const days = new Map();
    let undated = 0;
    for (const row of rows) {
      const dateText = row.value('date');
      if (!dateText || /^(?:grand )?totals?\b/i.test(dateText)) { undated += 1; continue; }
      const when = readDate(dateText, order);
      if (when.problem) { problems.push(`row ${row.number}: the date ${when.problem}`); continue; }
      const n = readNumber(row.value('total'), decimal);
      const text = n.text?.replace(/\.0+$/, '');
      if (!text || !/^\d+$/.test(text) || Number(text) > MAX_COUNT) { problems.push(`row ${row.number}: "${row.value('total')}" isn't a whole number`); continue; }
      if (days.has(when.date) && days.get(when.date) !== Number(text)) { problems.push(`row ${row.number}: ${when.date} is there twice with different numbers`); continue; }
      days.set(when.date, Number(text));
    }
    this.#refuse(problems);
    const have = new Map(this.library.list('audience_counts').filter((c) => c.measure === name).map((c) => [c.counted_on, c]));
    const fresh = [...days].filter(([day]) => !have.has(day));
    const changed = [...days].filter(([day, total]) => have.has(day) && have.get(day).total !== total);
    if (save) {
      if (!fresh.length && !changed.length) throw new CatalogError('Every count in this file is in your library already, so nothing was brought in.');
      this.library.db.transaction(() => {
        for (const [day, total] of fresh) this.library.put('audience_counts', { measure: name, counted_on: day, total });
        for (const [day, total] of changed) this.library.put('audience_counts', { id: have.get(day).id, total });
      })();
    }
    return { added: fresh.length, changed: changed.length, same: days.size - fresh.length - changed.length, undated, saved: save };
  }
}

module.exports = { Promotion };
