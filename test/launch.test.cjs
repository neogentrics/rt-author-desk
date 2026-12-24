'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApi } = require('../src/main/api');
const { Library } = require('../src/main/storage/library');

function start(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-launch-'));
  const library = new Library(dir).open();
  t.after(() => { library.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const { call } = createApi(library, { now: () => new Date(2027, 0, 1), locale: 'en-US' });
  const ok = (name, args) => { const result = call(name, args); assert.ok(result.ok, result.message); return result.value; };
  const book = ok('saveBook', { title: 'One' }).id;
  return { library, ok, call, book };
}

test('moving the release date moves every task, and a late cover is named first', (t) => {
  const { ok, book } = start(t);
  const launch = ok('saveLaunch', { book_id: book, release_on: '2027-03-01' }).id;
  let [plan] = ok('launches').launches;
  assert.equal(plan.tasks.length, 10);
  assert.equal(plan.tasks[0].due_on, '2026-12-01');
  ok('saveLaunch', { id: launch, release_on: '2027-02-01' });
  [plan] = ok('launches').launches;
  assert.equal(plan.tasks[0].due_on, '2026-11-03');
  const blocking = ok('desk').launchBlockers;
  assert.deepEqual([blocking[0].kind, blocking[0].book], ['cover', 'One']);
  ok('saveLaunchTask', { id: plan.tasks[0].id, done: true });
  assert.ok(!ok('desk').launchBlockers.some((b) => b.title === plan.tasks[0].title));
  // A task typed with a date keeps its distance from the release.
  const task = ok('saveLaunchTask', { launch_id: launch, title: 'Poster', due_on: '2027-01-25', kind: 'promo' }).id;
  ok('saveLaunch', { id: launch, release_on: '2027-02-08' });
  assert.equal(ok('launches').launches[0].tasks.find((x) => x.id === task).due_on, '2027-02-01');
});

test('a plan can become the template, and spacing rules warn', (t) => {
  const { ok, book, call } = start(t);
  const launch = ok('saveLaunch', { book_id: book, release_on: '2027-03-01' }).id;
  assert.match(call('saveLaunch', { book_id: book, release_on: '2027-04-01' }).message, /already has/);
  for (const task of ok('launches').launches[0].tasks.slice(1)) ok('removeLaunchTask', { id: task.id });
  ok('keepLaunchTemplate', { id: launch });
  const second = ok('saveBook', { title: 'Two' }).id;
  ok('saveLaunch', { book_id: second, release_on: '2027-03-11' });
  ok('saveLaunchRules', { series_gap_days: '', any_gap_days: '30' });
  const plan = ok('launches').launches.find((l) => l.book_id === second);
  assert.equal(plan.tasks.length, 1);
  assert.match(plan.warnings[0], /10 days from "One"; your rule asks for 30/);
});

test('the listing kit follows the book until a store has its own words, and names what is over a limit', (t) => {
  const { ok, book, library } = start(t);
  const amazon = library.list('stores').find((s) => /amazon|kdp/i.test(s.name)) ?? library.put('stores', { name: 'Amazon KDP' });
  ok('saveListingText', { book_id: book, description: 'x'.repeat(4001), keywords: 'a\nb\nc\nd\ne\nf\ng\nh', categories: 'Fiction, general' });
  let store = ok('listingKit', { book_id: book }).stores.find((s) => s.id === amazon.id);
  assert.equal(store.problems.length, 2);
  ok('saveListingText', { book_id: book, store_id: amazon.id, description: 'Short.', keywords: 'a, b', categories: '' });
  store = ok('listingKit', { book_id: book }).stores.find((s) => s.id === amazon.id);
  assert.deepEqual([store.problems, store.text.description, store.text.categories], [[], 'Short.', 'Fiction, general']);
  ok('saveStoreLimits', { store_id: amazon.id, description_chars: '3' });
  store = ok('listingKit', { book_id: book }).stores.find((s) => s.id === amazon.id);
  assert.match(store.problems[0], /6, and the limit is 3/);
});

test('a store checklist is ticked for each edition, and what is removed comes back from the Trash', (t) => {
  const { ok, book, library } = start(t);
  const edition = ok('saveEdition', { book_id: book, format: 'ebook' }).id;
  const store = library.list('stores')[0].id;
  ok('addStarterChecks', { store_id: store });
  const item = () => ok('listingKit', { book_id: book }).stores.find((s) => s.id === store).checks[0];
  ok('tickListing', { check_id: item().id, edition_id: edition, done: true });
  assert.equal(item().ticked[0].done, true);
  ok('removeListingCheck', { id: item().id });
  const launch = ok('saveLaunch', { book_id: book, release_on: '2027-03-01' }).id;
  ok('removeLaunch', { id: launch });
  assert.equal(ok('launches').launches.length, 0);
  for (const binned of ok('trash')) ok('restoreTrash', { id: binned.id });
  assert.equal(ok('launches').launches[0].tasks.length, 10);
  assert.equal(item().ticked[0].done, true);
});
