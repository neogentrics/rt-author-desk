'use strict';
// Accounts: every service the business uses (a store, a mailing list, a web host), what it costs and when it renews.
// There is no password in here, on purpose. Logins belong in the locked vault, which is a later part of 1.3.
const { CatalogError } = require('./catalog');
const { KINDS, PERIODS, PRIORITIES, STATUSES } = require('../shared/accounts');
const { daysBetween, isRealDate } = require('../shared/dates');
const { MoneyError, add, format, money, parseMoney, toDecimalString, zero } = require('../shared/money');

const REMIND_DAYS = 30;
const TEXT = ['purpose', 'login_email', 'account_number', 'plan', 'notes'];
const label = (list, key) => list.find(([value]) => value === key)?.[1] ?? '';
const rank = (list, key) => {
  const at = list.findIndex(([value]) => value === key);
  return at === -1 ? list.length : at;
};

// The same day some months on. A day the month doesn't have becomes its last one (31 January and a month is 28 February).
function addMonths(day, months) {
  const [year, month, date] = day.split('-').map(Number);
  const at = year * 12 + (month - 1) + months;
  const toYear = Math.floor(at / 12);
  const toMonth = (at % 12) + 1;
  const last = new Date(Date.UTC(toYear, toMonth, 0)).getUTCDate();
  const pad = (n, width = 2) => String(n).padStart(width, '0');
  return `${pad(toYear, 4)}-${pad(toMonth)}-${pad(Math.min(date, last))}`;
}

// The first renewal after both today and the one on record. Counted from the one on record each time, so a day at the
// end of a month doesn't creep earlier. Null for something paid once.
function nextRenewal(date, period, today) {
  const step = { month: 1, year: 12 }[period];
  if (!step) return null;
  const after = date > today ? date : today;
  let times = 1;
  while (addMonths(date, step * times) <= after) times += 1;
  return addMonths(date, step * times);
}

class Accounts {
  constructor(library) {
    this.library = library;
  }

  save(fields) {
    const existing = fields.id === undefined ? null : this.library.get('accounts', fields.id);
    if (fields.id !== undefined && !existing) throw new CatalogError("That account isn't in your list.");
    const record = existing ? { id: existing.id } : {};
    if (!existing || 'name' in fields) {
      record.name = String(fields.name ?? '').trim();
      if (!record.name) throw new CatalogError('An account needs a name, such as the name of the service.');
    }
    for (const key of TEXT) if (key in fields) record[key] = String(fields[key] ?? '').trim();
    const choose = (key, list, fallback, what) => {
      if (!(key in fields)) return;
      const value = fields[key] || fallback;
      if (value !== fallback && !list.some(([known]) => known === value)) throw new CatalogError(`"${value}" is not ${what}.`);
      record[key] = value;
    };
    choose('kind', KINDS, 'other', 'a kind of account');
    choose('status', STATUSES, 'in-use', 'a status');
    choose('priority', PRIORITIES, '', 'a priority');
    choose('period', PERIODS, '', 'how often something is paid');
    if ('store_id' in fields) {
      if (fields.store_id && !this.library.get('stores', fields.store_id)) throw new CatalogError("That store isn't in your library.");
      record.store_id = fields.store_id || null;
    }
    if ('renews_on' in fields) {
      if (fields.renews_on && !isRealDate(fields.renews_on)) {
        throw new CatalogError(`"${fields.renews_on}" is not a real date. Write it as year-month-day, such as 2027-03-14.`);
      }
      record.renews_on = fields.renews_on || null;
    }
    if ('amount' in fields || 'currency' in fields || 'period' in fields) Object.assign(record, this.#cost(fields, existing, record));
    return this.library.put('accounts', record);
  }

  // The cost as it will be: what was typed now, over what was there. Worked out again from the written amount, because
  // the smallest unit differs between currencies (yen have none).
  #cost(fields, existing, record) {
    const before = existing?.cost == null ? '' : toDecimalString(money(BigInt(existing.cost), existing.currency));
    const amount = String(('amount' in fields ? fields.amount : before) ?? '').trim();
    if (!amount) return { cost: null, currency: null };
    const currency = String(('currency' in fields ? fields.currency : existing?.currency) ?? '').trim().toUpperCase();
    if (!currency) throw new CatalogError('Which currency is the cost in? Use its three-letter code, such as USD, GBP or EUR.');
    if (!(record.period ?? existing?.period)) throw new CatalogError('Is that cost paid every month, every year or once? Choose how often.');
    // A comma before the last one or two digits is a decimal comma, and reading past it would make 12,50 into 1250.
    if (/,\d{1,2}$/.test(amount)) throw new CatalogError(`Write "${amount}" with a point for the cents, such as 12.50.`);
    let cost;
    try {
      cost = parseMoney(amount, currency);
    } catch (error) {
      if (!(error instanceof MoneyError)) throw error;
      if (/currency/i.test(error.message)) throw new CatalogError(`${currency} isn't a currency this app knows. Use its three-letter code, such as USD, GBP or EUR.`);
      throw new CatalogError(`"${amount}" isn't an amount. Write it such as 12.99.`);
    }
    if (cost.minor < 0n) throw new CatalogError("A cost can't be below zero.");
    return { cost: cost.minor.toString(), currency };
  }

  // Every account, in the order of the screen: by kind, closed ones last, then priority and name.
  list({ today, locale } = {}) {
    const stores = new Map(this.library.list('stores').map((store) => [store.id, store.name]));
    return this.library.list('accounts').map((account) => {
      const cost = account.cost == null ? null : money(BigInt(account.cost), account.currency);
      const days = account.renews_on && account.status !== 'closed' ? daysBetween(today, account.renews_on) : null;
      return {
        ...account,
        kind_label: label(KINDS, account.kind),
        status_label: label(STATUSES, account.status),
        priority_label: label(PRIORITIES, account.priority),
        store_name: stores.get(account.store_id) ?? null,
        amount: cost ? toDecimalString(cost) : '',
        cost_shown: cost ? format(cost, locale) : null,
        renewal: days === null ? null : { days, soon: days <= REMIND_DAYS, next: nextRenewal(account.renews_on, account.period, today) },
      };
    }).sort((a, b) => rank(KINDS, a.kind) - rank(KINDS, b.kind) || Number(a.status === 'closed') - Number(b.status === 'closed')
      || rank(PRIORITIES, a.priority) - rank(PRIORITIES, b.priority) || a.name.localeCompare(b.name));
  }

  // What a year costs, for the accounts in use, one total for each currency. Currencies are never added together.
  yearly({ locale } = {}) {
    const totals = new Map();
    let uncounted = 0;
    for (const account of this.library.list('accounts')) {
      if (account.status !== 'in-use') continue;
      if (account.cost == null) {
        uncounted += 1;
        continue;
      }
      const times = { month: 12n, year: 1n }[account.period];
      if (!times) continue; // paid once
      const total = totals.get(account.currency) ?? zero(account.currency);
      totals.set(account.currency, add(total, money(BigInt(account.cost) * times, account.currency)));
    }
    return {
      totals: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)).map((t) => ({ currency: t.currency, shown: format(t, locale) })),
      withoutCost: uncounted,
    };
  }

  // What the Desk reminds you of: renewals in the next 30 days, and dates that have passed and not been moved on.
  renewals({ today, locale } = {}) {
    return this.list({ today, locale }).filter((a) => a.renewal?.soon)
      .map((a) => ({ id: a.id, name: a.name, date: a.renews_on, days: a.renewal.days, cost_shown: a.cost_shown, period: a.period }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  }
}

module.exports = { Accounts, REMIND_DAYS, addMonths, nextRenewal };
