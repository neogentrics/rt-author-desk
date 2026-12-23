'use strict';
// Printing cost from a store's published table (#64).
const assert = require('node:assert/strict');
const test = require('node:test');
const { printingCost, trimInches } = require('../src/main/printing');

const base = { storeId: 'store-kdp', format: 'paperback', currency: 'USD', trim: '5.5 x 8.5' };
const cost = (more) => { const got = printingCost({ ...base, ...more }); return got.why ?? `${got.cost.digits}/${got.cost.scale}`; };

test('printing: the figures KDP publishes, by pages, ink and trim', () => {
  assert.equal(cost({ pages: 300 }), '4600/3', '1.00 + 300 x 0.012');
  assert.equal(cost({ pages: 100 }), '230/2', 'a short book has a flat figure');
  assert.equal(cost({ pages: 110 }), '230/2', 'the flat figure runs to 110 pages on Amazon.com');
  assert.equal(cost({ pages: 109, trim: '8.5 x 11' }), '284/2');
  assert.equal(cost({ pages: 112 }), '2344/3', '1.00 + 112 x 0.012');
  assert.equal(cost({ pages: 299 }), '4600/3', 'an odd count is printed one page up');
  assert.equal(cost({ pages: 300, trim: '8.5 x 11' }), '6100/3', 'a large trim');
  assert.equal(cost({ pages: 100, ink: 'standard color' }), '35500/4');
  assert.equal(cost({ pages: 300, format: 'hardcover' }), '9250/3', 'the example on KDP\'s own page: 9.25');
  assert.match(cost({ pages: 900 }), /24 to 828 pages/);
  assert.equal(printingCost({ ...base, pages: '' }), null, 'with no page count the figure is asked for, the same way for every store');
  assert.equal(printingCost({ ...base, storeId: 'store-bn', pages: 300 }), null, 'a store with no table is left to the typed figure');
});

test('printing: a trim size is read in inches or millimetres', () => {
  assert.deepEqual(trimInches('6 × 9 in'), { width: 6, height: 9 });
  assert.equal(Math.round(trimInches('155 x 229 mm').height), 9);
  assert.equal(trimInches('pocket'), null);
});
