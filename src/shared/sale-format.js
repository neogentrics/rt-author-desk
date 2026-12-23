'use strict';
// Which format a sale that matched nothing was of, when the report says enough to tell. Null when it doesn't.
const WORDS = [
  ['audiobook', /audio|audible|narrat/i],
  ['hardcover', /hard ?cover|hardback|casebound/i],
  ['paperback', /paperback|soft ?cover|\bprint/i],
  ['ebook', /e-?book|kindle|epub|digital|electronic/i],
];

function saleFormat({ storeId, storeItem = '', kind = '' }) {
  const said = WORDS.find(([, pattern]) => pattern.test(kind));
  if (said) return said[0];
  if (storeId === 'store-acx') return 'audiobook';
  // On Amazon only a Kindle book is known by a code starting B0; a printed one is known by its ISBN.
  if (storeId === 'store-kdp' && /^B0[A-Z0-9]{8}$/i.test(storeItem)) return 'ebook';
  return null;
}

module.exports = { saleFormat };
