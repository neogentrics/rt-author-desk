'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Accounts, addMonths, nextRenewal } = require('../src/main/accounts');
const { createApi } = require('../src/main/api');
const { Catalog, CatalogError } = require('../src/main/catalog');
const { exportAll } = require('../src/main/export');
const { migrate, openDatabase } = require('../src/main/storage/database');
const { Library } = require('../src/main/storage/library');
const { STEPS, TABLES } = require('../src/main/storage/schema');
const { Trash } = require('../src/main/trash');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-test-'));
const refused = (fn, pattern) => assert.throws(fn, (e) => e instanceof CatalogError && pattern.test(e.message), String(pattern));
const TODAY = '2027-03-10';

function start() {
  const library = new Library(temp(), { now: () => new Date('2027-03-10T12:00:00Z') }).open();
  return { library, accounts: new Accounts(library), catalog: new Catalog(library), trash: new Trash(library, { now: () => new Date('2027-03-10T12:00:00Z') }) };
}
const find = (accounts, name) => accounts.list({ today: TODAY, locale: 'en-US' }).find((a) => a.name === name);

test('a name is enough, and the rest starts as in use, of no kind in particular, with no cost', () => {
  const { library, accounts } = start();
  accounts.save({ name: '  Made-up Host  ' });
  const one = find(accounts, 'Made-up Host');
  assert.deepEqual([one.kind, one.status, one.priority, one.period, one.cost, one.currency, one.renews_on], ['other', 'in-use', '', '', null, null, null]);
  assert.equal(one.renewal, null);
  refused(() => accounts.save({ name: '   ' }), /needs a name/);
  refused(() => accounts.save({ id: one.id, name: '' }), /needs a name/);
  refused(() => accounts.save({ id: 'nothing', plan: 'x' }), /isn't in your list/);
  // The form sends null for a choice left blank.
  accounts.save({ id: one.id, kind: null, status: null, priority: null, period: null, store_id: null, renews_on: null });
  assert.deepEqual([find(accounts, 'Made-up Host').kind, find(accounts, 'Made-up Host').status], ['other', 'in-use']);
  refused(() => accounts.save({ id: one.id, status: 'gone' }), /not a status/);
  refused(() => accounts.save({ id: one.id, renews_on: '2027-02-30' }), /not a real date/);
  refused(() => accounts.save({ id: one.id, store_id: 'store-nowhere' }), /isn't in your library/);
  library.close();
});

test('a cost is kept as whole units of its currency, and needs a currency and how often', () => {
  const { library, accounts } = start();
  const id = accounts.save({ name: 'Made-up Mail', amount: '12.5', currency: 'usd', period: 'month' }).id;
  assert.deepEqual([find(accounts, 'Made-up Mail').cost, find(accounts, 'Made-up Mail').currency, find(accounts, 'Made-up Mail').amount], ['1250', 'USD', '12.50']);
  accounts.save({ id, amount: '1,200.00' });
  assert.equal(find(accounts, 'Made-up Mail').cost, '120000', 'a comma between thousands is read when the cents say which it is');
  refused(() => accounts.save({ id, amount: '1,234' }), /could mean/);
  refused(() => accounts.save({ id, amount: '-3' }), /below zero/);
  refused(() => accounts.save({ id, amount: 'free' }), /isn't an amount/);
  refused(() => accounts.save({ id, currency: 'ZZZ' }), /isn't a currency/);
  refused(() => accounts.save({ id, currency: '' }), /Which currency/);
  refused(() => accounts.save({ id, period: null }), /how often/);
  refused(() => accounts.save({ name: 'No period', amount: '5', currency: 'USD' }), /how often/);
  // Yen have no smaller unit, so the same written amount is a different number of units.
  accounts.save({ id, amount: '500' });
  accounts.save({ id, currency: 'JPY' });
  assert.deepEqual([find(accounts, 'Made-up Mail').cost, find(accounts, 'Made-up Mail').amount], ['500', '500']);
  accounts.save({ id, amount: '' });
  assert.deepEqual([find(accounts, 'Made-up Mail').cost, find(accounts, 'Made-up Mail').currency], [null, null]);
  library.close();
});

test('a year counts the accounts in use, monthly ones twelve times, one total for each currency', () => {
  const { library, accounts } = start();
  accounts.save({ name: 'Monthly', amount: '9.99', currency: 'USD', period: 'month' });
  accounts.save({ name: 'Yearly', amount: '100', currency: 'USD', period: 'year' });
  accounts.save({ name: 'Pounds', amount: '20', currency: 'GBP', period: 'year' });
  accounts.save({ name: 'Once', amount: '250', currency: 'USD', period: 'once' });
  accounts.save({ name: 'Paused', amount: '999', currency: 'USD', period: 'year', status: 'paused' });
  accounts.save({ name: 'Closed', amount: '999', currency: 'USD', period: 'year', status: 'closed' });
  accounts.save({ name: 'Unknown' });
  assert.deepEqual(accounts.yearly({ locale: 'en-US' }), { totals: [{ currency: 'GBP', shown: '£20.00' }, { currency: 'USD', shown: '$219.88' }], withoutCost: 1 });
  library.close();
});

test('the next renewal is a month or a year on, counted from the date on record', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2027-01-31', 2), '2027-03-31', 'the end of a month does not creep earlier');
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
  assert.equal(addMonths('2027-12-15', 1), '2028-01-15');
  assert.equal(nextRenewal('2027-03-20', 'month', TODAY), '2027-04-20', 'renewed early, so one on from the date');
  assert.equal(nextRenewal('2026-11-30', 'month', TODAY), '2027-03-30', 'long past, so the first one after today');
  assert.equal(nextRenewal(TODAY, 'year', TODAY), '2028-03-10');
  assert.equal(nextRenewal('2027-03-20', 'once', TODAY), null);
  assert.equal(nextRenewal('2027-03-20', '', TODAY), null);
});

test('the Desk is told of renewals within 30 days and dates gone by, and never of a closed account', () => {
  const { library, accounts } = start();
  accounts.save({ name: 'Past', renews_on: '2027-03-01', period: 'year' });
  accounts.save({ name: 'In thirty', renews_on: '2027-04-09' });
  accounts.save({ name: 'In thirty one', renews_on: '2027-04-10' });
  accounts.save({ name: 'Paused soon', renews_on: '2027-03-12', status: 'paused' });
  accounts.save({ name: 'Closed soon', renews_on: '2027-03-12', status: 'closed' });
  assert.deepEqual(accounts.renewals({ today: TODAY }).map((r) => [r.name, r.days]), [['Past', -9], ['Paused soon', 2], ['In thirty', 30]]);
  const api = createApi(library, { now: () => new Date(2027, 2, 10, 12), locale: 'en-US' });
  assert.deepEqual(api.call('desk').value.renewals.map((r) => r.name), ['Past', 'Paused soon', 'In thirty']);
  library.close();
});

test('the list is by kind, then closed last, priority and name, and the window gets what it needs', () => {
  const { library, accounts } = start();
  accounts.save({ name: 'Zed', kind: 'store', priority: 'high' });
  accounts.save({ name: 'Alpha', kind: 'store' });
  accounts.save({ name: 'Gone', kind: 'store', status: 'closed', priority: 'high' });
  accounts.save({ name: 'Post', kind: 'marketing', amount: '5', currency: 'GBP', period: 'month' });
  const api = createApi(library, { now: () => new Date(2027, 2, 10, 12), locale: 'en-US' });
  const { value } = api.call('accounts');
  assert.deepEqual(value.accounts.map((a) => a.name), ['Zed', 'Alpha', 'Gone', 'Post']);
  assert.equal(value.currency, 'GBP', 'a new account starts in the currency used most');
  assert.equal(value.accounts[3].cost_shown, '£5.00');
  assert.equal(value.stores.length, 9);
  assert.equal(api.call('saveAccount', { name: '' }).ok, false);
  library.close();
});

test('nothing in the account table can hold a password', () => {
  assert.deepEqual(TABLES.accounts.filter((column) => /pass|secret|pin|code|answer|key|token/i.test(column)), []);
});

test('a removed account waits in the Trash and comes back exactly', () => {
  const { library, accounts, catalog, trash } = start();
  const store = catalog.saveStore({ name: 'Made-up Shop' });
  const id = accounts.save({ name: 'Shop login', store_id: store.id, account_number: 'TEST-1', amount: '3', currency: 'EUR', period: 'month' }).id;
  refused(() => catalog.removeStore(store.id), /belongs to this store/);
  const before = library.get('accounts', id);
  trash.removeAccount(id);
  assert.equal(library.get('accounts', id), null);
  const [item] = trash.list();
  assert.deepEqual([item.kind, item.label, item.restorable], ['account', 'Shop login', true]);
  trash.restore(item.id);
  assert.deepEqual(library.get('accounts', id), before);
  // A store that has gone since leaves the account without one.
  trash.removeAccount(id);
  catalog.removeStore(store.id);
  trash.restore(trash.list()[0].id);
  assert.equal(library.get('accounts', id).store_id, null);
  library.close();
});

test('a library from step 12 gains accounts, and what was in its Trash is still there, in order', () => {
  const file = path.join(temp(), 'old.db');
  const key = crypto.randomBytes(32);
  let db = openDatabase(file, key);
  migrate(db, file, { steps: STEPS.filter((s) => s.version <= 12) });
  const add = db.prepare("INSERT INTO trash_items (id, kind, label, payload, created_at, updated_at, device_id) VALUES (?, 'book', ?, '{}', '2027-01-01', '2027-01-01', 'd')");
  add.run('t2', 'First');
  add.run('t1', 'Second');
  db.close();
  db = openDatabase(file, key);
  const result = migrate(db, file, { steps: STEPS });
  assert.deepEqual([result.from, result.to], [12, STEPS.at(-1).version]);
  assert.deepEqual(db.prepare('SELECT label FROM trash_items ORDER BY rowid').all().map((r) => r.label), ['First', 'Second']);
  assert.equal(db.prepare('SELECT count(*) AS n FROM accounts').get().n, 0);
  db.prepare("INSERT INTO trash_items (id, kind, label, payload, created_at, updated_at, device_id) VALUES ('t3', 'account', 'x', '{}', '2027-01-01', '2027-01-01', 'd')").run();
  db.close();
});

test('accounts are in the export, with the cost as a decimal and a warning about what the folder holds', () => {
  const { library, accounts } = start();
  accounts.save({ name: '=HYPERLINK("x")', login_email: 'writer@example.com', account_number: 'TEST-2', amount: '12.50', currency: 'USD', period: 'year' });
  const { folder } = exportAll(library, temp(), { now: () => new Date('2027-03-10T12:00:00Z') });
  const [row] = JSON.parse(fs.readFileSync(path.join(folder, 'library.json'), 'utf8')).tables.accounts;
  assert.deepEqual([row.account_number, row.cost, row.currency], ['TEST-2', '1250', 'USD']);
  const csv = fs.readFileSync(path.join(folder, 'csv', 'accounts.csv'), 'utf8');
  assert.match(csv, /cost_decimal/);
  assert.match(csv, /12\.50/);
  assert.match(csv, /'=HYPERLINK/, 'a spreadsheet cannot run a name as a formula');
  assert.match(fs.readFileSync(path.join(folder, 'README.txt'), 'utf8'), /login emails and account numbers/);
  library.close();
});

test('a cost typed with a decimal comma is read the same way a price is', () => {
  const { library, accounts } = start();
  accounts.save({ name: 'Mailing list', amount: '12,50', currency: 'EUR', period: 'month' });
  assert.equal(library.list('accounts')[0].cost, '1250');
  library.close();
});
