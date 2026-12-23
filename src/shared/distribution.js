'use strict';
// Where each service sends a book (#56), read from the services' own pages on 23 December 2026 (ACX, IngramSpark's distribution page,
// Draft2Digital's partners, Kobo Writing Life, Lulu's help, KDP's Expanded Distribution). Most of these are choices the author makes per
// title, so nothing is taken as switched on until the author ticks it; ACX sends to all of its places. A service offering a book does not
// mean a shop carries it, so what is worked out here is always "expected" until a listing for that shop is added.

// Places a book can end up. A `store` id is a column the app already has; the rest can't be listed on directly, so they are locked.
const PLACES = [
  { id: 'store-kdp', name: 'Amazon' },
  { id: 'store-bn-press', name: 'Barnes & Noble' },
  { id: 'store-apple-books', name: 'Apple Books' },
  { id: 'store-kobo', name: 'Kobo' },
  { id: 'place-audible', name: 'Audible', locked: true },
  { id: 'place-walmart', name: 'Walmart', locked: true },
  { id: 'place-bookshops', name: 'Bookshops and libraries (Ingram)', locked: true },
  { id: 'place-libraries', name: 'Libraries (OverDrive and others)', locked: true },
];
const PRINT = ['paperback', 'hardcover', 'large print'];

const to = (formats, places, automatic = false) => ({ formats, places, automatic });
const ROUTES = {
  'store-acx': [to(['audiobook'], ['place-audible', 'store-kdp', 'store-apple-books'], true)],
  'store-kdp': [to(['paperback'], ['place-bookshops'])],
  'store-ingramspark': [
    to(PRINT, ['store-kdp', 'store-bn-press', 'place-walmart', 'place-bookshops']),
    to(['ebook'], ['store-kdp', 'store-apple-books', 'store-bn-press', 'store-kobo', 'place-libraries']),
  ],
  'store-draft2digital': [
    to(['ebook'], ['store-apple-books', 'store-bn-press', 'store-kobo', 'store-kdp', 'place-libraries']),
    to(PRINT, ['store-kdp', 'place-bookshops']),
  ],
  'store-lulu': [
    to(PRINT, ['store-kdp', 'store-bn-press', 'place-bookshops']),
    to(['ebook'], ['store-kdp', 'store-bn-press', 'store-apple-books', 'store-kobo']),
  ],
  'store-kobo': [to(['ebook'], ['place-walmart', 'place-libraries']), to(['audiobook'], ['place-walmart'])],
};

const placeName = (id) => PLACES.find((p) => p.id === id)?.name ?? id;
const routeFor = (storeId, format) => (ROUTES[storeId] ?? []).find((r) => r.formats.includes(format)) ?? null;
const chosen = (listing) => String(listing.reaches ?? '').split(',').filter(Boolean);
const selling = (listing) => listing.status === 'live' || listing.status === 'pre-order';

// For one edition: place id → [{ from, listing, confirmed }], one entry for each different feed that puts the book there. `from` is the
// service the author would change it at. A listing on the shop itself is a confirmed feed: its own, or the distributor's it came through.
function feedsOf(listings, format) {
  const feeds = new Map();
  const add = (place, from, listing, confirmed) => {
    const list = feeds.get(place) ?? [];
    const same = list.find((f) => f.from === from);
    if (same) same.confirmed ||= confirmed;
    else list.push({ from, listing, confirmed });
    feeds.set(place, list);
  };
  for (const listing of listings.filter(selling)) {
    add(listing.store_id, listing.route === 'distributor' ? listing.via_store_id : listing.store_id, listing, true);
    if (listing.route === 'distributor') continue;
    const route = routeFor(listing.store_id, format);
    if (!route) continue;
    for (const place of route.automatic ? route.places : route.places.filter((p) => chosen(listing).includes(p))) add(place, listing.store_id, listing, false);
  }
  return feeds;
}

module.exports = { PLACES, ROUTES, feedsOf, placeName, routeFor };
