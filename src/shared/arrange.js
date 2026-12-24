'use strict';
// How a list is sorted and laid out, and which books a saved view shows. No page here, so the tests reach all of it.
(function defineArrange(root) {
const MONTHS = 'january february march april may june july august september october november december'.split(' ');

// What a cell's words sort as: a number (money, counts, percentages), a date written out, or the words themselves. Nothing written
// gives null, and those rows go last whichever way the list is sorted.
function sortKey(text) {
  const t = String(text ?? '').trim();
  if (!t || t === '—') return null;
  const date = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$|^(\d{1,2}) ([A-Za-z]{3,9})\.? (\d{4})$/.exec(t);
  if (date) {
    const word = (date[1] ?? date[5]).toLowerCase();
    const month = MONTHS.findIndex((m) => m.startsWith(word));
    if (month >= 0) return Number(date[3] ?? date[6]) * 10000 + (month + 1) * 100 + Number(date[2] ?? date[4]);
  }
  const bare = t.replace(/^[^\d(+-]{0,4}(?=[\d(+-])/, '').replace(/\s?(?:%|[A-Z]{3}|[^\d\s.,()]{1,3})$/, '');
  if (/^[+-]?\(?[^\d]{0,3}\d[\d.,\s\u00a0']*\)?$/.test(bare)) {
    let digits = bare.replace(/[^\d.,]/g, '');
    digits = /,\d{1,2}$/.test(digits) ? digits.replace(/\./g, '').replace(',', '.') : digits.replace(/,/g, '');
    const n = Number(digits);
    if (Number.isFinite(n)) return /^-|^\(/.test(bare) || t.startsWith('-') ? -n : n;
  }
  return t;
}

// -1, 0 or 1 for two cells; `direction` is 'ascending' or 'descending'. Numbers come before words.
function compareCells(a, b, direction = 'ascending') {
  const x = sortKey(a);
  const y = sortKey(b);
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  let way;
  if (typeof x === 'number' && typeof y === 'number') way = x - y;
  else if (typeof x === 'number') way = -1;
  else if (typeof y === 'number') way = 1;
  else way = x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' });
  return Math.sign(way) * (direction === 'descending' ? -1 : 1);
}

// The columns in the order to show them: the ones kept, then any the list has gained since. Gives positions in `names`.
function columnOrder(names, kept = []) {
  const order = [];
  for (const name of kept) {
    const at = names.findIndex((n, i) => n === name && !order.includes(i));
    if (at >= 0) order.push(at);
  }
  names.forEach((_, i) => { if (!order.includes(i)) order.push(i); });
  return order;
}

// ---- Which books a view shows. ----

const NEEDS = [['cover', 'A final cover'], ['files', 'Final files'], ['isbn', 'An ISBN'], ['date', 'A release date'], ['clash', 'A clash to fix']];
const FILTER_KEYS = ['text', 'status', 'format', 'series_id', 'pen_name_id', 'needs'];

const cleanFilter = (filter) => Object.fromEntries(FILTER_KEYS.map((key) => [key, String(filter?.[key] ?? '').trim().slice(0, 100)]).filter(([, value]) => value));

function filterBooks(books, filter) {
  const f = cleanFilter(filter);
  const words = (f.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return books.filter((book) => {
    const text = [book.title, book.subtitle, book.series_name, book.pen_name].join(' ').toLowerCase();
    return words.every((word) => text.includes(word))
      && (!f.status || book.business_status === f.status)
      && (!f.format || book.formats.includes(f.format))
      && (!f.series_id || book.series_id === f.series_id)
      && (!f.pen_name_id || book.pen_name_id === f.pen_name_id)
      && (!f.needs || (f.needs === 'clash' ? book.clash_count > 0 : (book.needs ?? []).includes(f.needs)));
  });
}

const arrangeApi = { NEEDS, cleanFilter, columnOrder, compareCells, filterBooks, sortKey };
if (typeof module !== 'undefined' && module.exports) module.exports = arrangeApi;
else root.ADArrange = arrangeApi;
})(typeof window !== 'undefined' ? window : globalThis);
