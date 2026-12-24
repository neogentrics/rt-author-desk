'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApi } = require('../src/main/api');
const { Library } = require('../src/main/storage/library');
const { yearEnd } = require('../src/main/year-end');

function start(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-promotion-'));
  const library = new Library(dir).open();
  t.after(() => { library.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const api = createApi(library, { now: () => new Date(2027, 5, 15), locale: 'en-US' });
  const ok = (name, args) => { const result = api.call(name, args); assert.ok(result.ok, result.message); return result.value; };
  const book = ok('saveBook', { title: 'One' }).id;
  const edition = ok('saveEdition', { book_id: book, format: 'paperback' }).id;
  return { api, library, ok, book, edition };
}

const csv = (lines) => Buffer.from(`${lines.join('\n')}\n`);

test('a campaign sets what was spent beside what the book made over the same dates, and Profit counts it', (t) => {
  const { ok, library, book, edition } = start(t);
  const campaign = ok('saveCampaign', { name: 'Spring ads', book_id: book, starts_on: '2027-04-01', ends_on: '2027-04-30', amount: '50', currency: 'USD' }).id;
  ok('saveSale', { edition_id: edition, units: 2, amount: '30', currency: 'USD', sold_on: '2027-04-10' });
  ok('saveSale', { edition_id: edition, units: 1, amount: '15', currency: 'USD', sold_on: '2027-05-10' });
  ok('saveSpend', { campaign_id: campaign, amount: '60', currency: 'USD', spent_on: '2027-04-05' });

  const [shown] = ok('promotion').campaigns;
  assert.deepEqual([shown.state, shown.spent, shown.earned, shown.over_budget], ['Finished', ['$60.00'], ['$30.00'], '$10.00']);
  const { profit } = ok('profit', { year: '2027' });
  assert.equal(profit.totals[0].costs, '$60.00');
  assert.equal(profit.books[0].rows[0].costs, '$60.00');
  assert.deepEqual(yearEnd(library, '2027').filter((r) => r.category === 'Advertising').map((r) => r.total), ['60.00']);
});

test('an ad report is checked, brought in once, and taken out and back as a whole', (t) => {
  const { api, ok } = start(t);
  const campaign = ok('saveCampaign', { name: 'Push', starts_on: '2027-05-01', ends_on: '2027-05-31' }).id;
  const file = api.promotion.open(csv([
    'Date,Campaign Name,Spend(USD),Clicks,Impressions',
    '2027-05-02,Push,4.50,12,900',
    '2027-05-02,Push,4.50,12,900',
    '2027-05-03,Other,9.00,1,10',
    '2027-07-01,Push,1.00,1,10',
    'Total,,19.00,26,1820',
  ]), 'ads.csv');
  const { spend } = file.sheets[0];
  assert.deepEqual([spend.date, spend.name, spend.spend, spend.clicks, spend.views], [0, 1, 2, 3, 4]);
  const args = { id: file.id, sheet: file.sheets[0].name, campaignId: campaign, mapping: spend, options: { currency: 'USD' }, only: 'push' };

  const looked = ok('readSpend', args);
  assert.deepEqual([looked.added, looked.total, looked.aside], [2, ['$9.00'], { other: 1, outside: 1, already: 0, undated: 1 }]);
  assert.equal(ok('promotion').campaigns[0].spent.length, 0, 'checking saves nothing');
  ok('bringInSpend', args);
  assert.deepEqual(ok('promotion').campaigns[0].spent, ['$9.00']);
  assert.equal(ok('promotion').campaigns[0].clicks, 24);
  assert.match(api.call('bringInSpend', args).message, /No row of this file is new/);

  ok('removeSpendFile', { campaign_id: campaign, file_name: 'ads.csv' });
  assert.equal(ok('promotion').campaigns[0].spent.length, 0);
  ok('restoreTrash', { id: ok('trash')[0].id });
  assert.deepEqual(ok('promotion').campaigns[0].spent, ['$9.00']);

  ok('removeCampaign', { id: campaign });
  assert.equal(ok('promotion').campaigns.length, 0);
  ok('restoreTrash', { id: ok('trash')[0].id });
  assert.deepEqual(ok('promotion').campaigns[0].spent, ['$9.00']);
});

test('a row that cannot be read stops the whole report', (t) => {
  const { api, ok } = start(t);
  const campaign = ok('saveCampaign', { name: 'Push', starts_on: '2027-05-01' }).id;
  const file = api.promotion.open(csv(['Date,Spend', '2027-05-02,4.50', '2027-05-03,lots']), 'ads.csv');
  const args = { id: file.id, sheet: file.sheets[0].name, campaignId: campaign, mapping: file.sheets[0].spend, options: { currency: 'USD' } };
  assert.match(api.call('bringInSpend', args).message, /row 3.*isn't a number/);
  assert.equal(ok('promotion').campaigns[0].spent.length, 0);
});

test('counts are kept one to a day, from the form or a file', (t) => {
  const { api, ok } = start(t);
  ok('saveCount', { measure: 'Mailing list', counted_on: '2027-01-01', total: 100 });
  ok('saveCount', { measure: 'Mailing list', counted_on: '2027-01-01', total: 110 });
  const file = api.promotion.open(csv(['Month,Subscribers', '2027-02,"1,250"', 'January 2027,120']), 'list.csv');
  const args = { id: file.id, sheet: file.sheets[0].name, measure: 'Mailing list', mapping: file.sheets[0].counts };
  assert.deepEqual([ok('bringInCounts', args).added, ok('readCounts', args).same], [2, 2]);
  const [list] = ok('promotion').audience;
  assert.deepEqual(list.counts.map((c) => [c.counted_on, c.total]), [['2027-01', 120], ['2027-01-01', 110], ['2027-02', 1250]]);
  assert.equal(list.change, 1140);
  ok('removeCount', { id: list.latest.id });
  assert.equal(ok('promotion').audience[0].latest.total, 110);
});
