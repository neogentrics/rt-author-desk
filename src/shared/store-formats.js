'use strict';
// Which formats each built-in store takes, so the grid doesn't offer a square that can't be filled. Where it isn't certain,
// the square is left open. A store you add yourself takes everything (an audio one, audiobooks only).
const PRINT = ['paperback', 'hardcover', 'large print'];
const TAKES = {
  'store-kdp': ['ebook', ...PRINT],
  'store-bn-press': ['ebook', ...PRINT],
  'store-acx': ['audiobook'],
  'store-google-play-books': ['ebook', 'audiobook'],
  'store-ingramspark': ['ebook', ...PRINT],
  'store-draft2digital': ['ebook', ...PRINT],
  'store-kobo': ['ebook', 'audiobook'],
  'store-apple-books': ['ebook', 'audiobook'],
  'store-lulu': ['ebook', ...PRINT],
};
// ACX sends an audiobook on to these, so their audiobook squares are filled 'through ACX'.
const FROM_ACX = ['store-kdp', 'store-apple-books'];

function takes(store, format) {
  if (store.kind === 'audio') return format === 'audiobook';
  return TAKES[store.id]?.includes(format) ?? true;
}

module.exports = { FROM_ACX, takes };
