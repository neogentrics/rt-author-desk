'use strict';
// Where services send a book (#56).
const assert = require('node:assert/strict');
const test = require('node:test');
const { feedsOf, routeFor } = require('../src/shared/distribution');

const listing = (store, more = {}) => ({ id: store, store_id: store, status: 'live', route: 'direct', via_store_id: null, reaches: '', ...more });
const shape = (feeds) => Object.fromEntries([...feeds].map(([place, list]) => [place, list.map((f) => `${f.from}${f.confirmed ? '!' : ''}`)]));

test('distribution: ACX sends to all of its places, the others only where the author switched it on', () => {
  assert.deepEqual(shape(feedsOf([listing('store-acx')], 'audiobook')), { 'store-acx': ['store-acx!'], 'place-audible': ['store-acx'], 'store-kdp': ['store-acx'], 'store-apple-books': ['store-acx'] });
  assert.deepEqual(shape(feedsOf([listing('store-ingramspark')], 'paperback')), { 'store-ingramspark': ['store-ingramspark!'] });
  assert.deepEqual(shape(feedsOf([listing('store-ingramspark', { reaches: 'place-walmart' })], 'paperback'))['place-walmart'], ['store-ingramspark']);
  assert.equal(routeFor('store-kdp', 'hardcover'), null, 'Expanded Distribution is for paperbacks');
});

test('distribution: a listing that is planned or pulled feeds nothing, and one through a distributor is that distributor\'s feed', () => {
  assert.equal(feedsOf([listing('store-acx', { status: 'planned' })], 'audiobook').size, 0);
  const feeds = feedsOf([listing('store-acx'), listing('store-kdp', { route: 'distributor', via_store_id: 'store-acx' })], 'audiobook');
  assert.deepEqual(shape(feeds)['store-kdp'], ['store-acx!'], 'the same feed, now seen on the shop');
  const two = feedsOf([listing('store-kdp'), listing('store-ingramspark', { reaches: 'store-kdp' })], 'paperback');
  assert.deepEqual(shape(two)['store-kdp'], ['store-kdp!', 'store-ingramspark']);
});
