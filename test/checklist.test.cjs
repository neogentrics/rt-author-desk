'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Checklist } = require('../src/main/checklist');
const { createApi } = require('../src/main/api');
const { Library } = require('../src/main/storage/library');
const { TEMPLATE } = require('../src/shared/checklist');

const TODAY = '2027-01-10';
function start(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-jobs-'));
  const library = new Library(dir).open();
  t.after(() => { library.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const checklist = new Checklist(library);
  const { call } = createApi(library, { now: () => new Date(2027, 0, 10) });
  const ok = (name, args) => { const result = call(name, args); assert.ok(result.ok, result.message); return result.value; };
  return { library, checklist, call, ok };
}
const find = (checklist, title) => checklist.list({ today: TODAY }).find((job) => job.title === title);

test('the starter list is added once, with what waits for what', (t) => {
  const { checklist } = start(t);
  assert.equal(checklist.addTemplate(), TEMPLATE.length);
  assert.equal(checklist.addTemplate(), 0);
  const stores = find(checklist, 'Open your store accounts');
  assert.deepEqual(stores.waiting_for.sort(), ['Open a bank account kept only for the business', 'Set up an email address for the business']);
  for (const item of TEMPLATE) assert.equal(find(checklist, item.title).waits_on.length, (item.after ?? []).length, item.title);
});

test('a job stops waiting when what it waits for is done, not needed or removed, and the wait comes back with it', (t) => {
  const { checklist, ok } = start(t);
  const first = checklist.save({ title: 'First' }).id;
  checklist.save({ title: 'Second', waits_on: [first] });
  assert.deepEqual(find(checklist, 'Second').waiting_for, ['First']);
  checklist.save({ id: first, status: 'done' }, { today: TODAY });
  assert.deepEqual(find(checklist, 'Second').waiting_for, []);
  assert.equal(find(checklist, 'First').done_on, TODAY);
  checklist.save({ id: first, status: 'to-do' }, { today: TODAY });
  assert.equal(find(checklist, 'First').done_on, null);
  checklist.save({ id: first, status: 'not-needed' });
  assert.deepEqual(find(checklist, 'Second').waiting_for, []);
  checklist.save({ id: first, status: 'to-do' });
  ok('removeJob', { id: first });
  assert.deepEqual(find(checklist, 'Second').waiting_for, []);
  const [removed] = ok('trash');
  assert.equal(removed.kind, 'job');
  ok('restoreTrash', { id: removed.id });
  assert.deepEqual(find(checklist, 'Second').waiting_for, ['First']);
});

test('jobs cannot wait for each other in a circle', (t) => {
  const { checklist } = start(t);
  const a = checklist.save({ title: 'A' }).id;
  const b = checklist.save({ title: 'B', waits_on: [a] }).id;
  const c = checklist.save({ title: 'C', waits_on: [b] }).id;
  assert.throws(() => checklist.save({ id: a, waits_on: [c] }), /waiting for each other/);
  assert.throws(() => checklist.save({ id: a, waits_on: [a] }), /waiting for each other/);
  assert.throws(() => checklist.save({ id: a, waits_on: ['nothing'] }), /isn't on your checklist/);
});

test('costs are totalled by currency, ahead and paid, and one not needed is left out', (t) => {
  const { checklist } = start(t);
  checklist.save({ title: 'Domain', amount: '12,50', currency: 'usd' });
  checklist.save({ title: 'Host', amount: '7.50', currency: 'USD' });
  checklist.save({ title: 'ISBNs', amount: '80', currency: 'GBP', status: 'done' }, { today: TODAY });
  checklist.save({ title: 'Skipped', amount: '500', currency: 'USD', status: 'not-needed' });
  const totals = checklist.totals({ locale: 'en-US' });
  assert.deepEqual(totals, { ahead: ['$20.00'], paid: ['£80.00'] });
  assert.throws(() => checklist.save({ title: 'Bad', amount: '5' }), /Which currency/);
});

test('the Desk is told of open jobs due within 14 days or overdue', (t) => {
  const { checklist, ok } = start(t);
  checklist.save({ title: 'Late', due_on: '2027-01-01' });
  checklist.save({ title: 'Soon', due_on: '2027-01-24' });
  checklist.save({ title: 'Later', due_on: '2027-01-25' });
  checklist.save({ title: 'Finished', due_on: '2027-01-11', status: 'done' }, { today: TODAY });
  assert.deepEqual(ok('desk').jobsDue.map((job) => job.title), ['Late', 'Soon']);
  assert.throws(() => checklist.save({ title: 'When', due_on: '2027-02-30' }), /not a real date/);
  assert.throws(() => checklist.save({ title: '  ' }), /needs a few words/);
});
