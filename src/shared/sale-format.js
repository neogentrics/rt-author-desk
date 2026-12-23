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

const plain = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

// The editions to put forward for a row whose title is exactly one book's: that book's, of the row's format where it is known.
// `likely` is set only when there is just the one, so the question opens with it already chosen. Nothing is matched without a yes.
function suggestEditions({ title }, format, books, editions) {
  const named = plain(title) ? books.filter((book) => plain(book.title) === plain(title)) : [];
  if (named.length !== 1) return { near: [], likely: null };
  const near = editions.filter((e) => e.book_id === named[0].id && (!format || e.format === format)).map((e) => e.id);
  return { near, likely: near.length === 1 ? near[0] : null };
}

module.exports = { saleFormat, suggestEditions };
