'use strict';
// What one printed copy costs, from a store's own published table (rates/printing.json). Exact: fixed + pages x per page, no rounding.
const { tables } = require('./rates/printing.json');
const { parseDecimal } = require('../shared/money');

const INKS = ['black', 'premium color', 'standard color'];

// "6 x 9", "5.5\" × 8.5\"", "155 x 229 mm": width and height in inches, or null when it can't be read.
function trimInches(text) {
  const numbers = String(text ?? '').replace(/,(\d)/g, '.$1').match(/\d+(\.\d+)?/g);
  if (!numbers || numbers.length < 2) return null;
  let [width, height] = numbers.slice(0, 2).map(Number);
  if (/mm/i.test(text) || width > 40) [width, height] = [width / 25.4, height / 25.4];
  else if (/cm/i.test(text)) [width, height] = [width / 2.54, height / 2.54];
  return width > 0 && height > 0 ? { width, height } : null;
}

const hasTable = (storeId, format, currency) => tables.some((t) => t.store_id === storeId && t.format === format && t.currency === currency);

// { cost: { digits, scale }, how, source }, or { why } in words, or null when the app has no table for this store or no page count.
function printingCost({ storeId, format, currency, pages, trim, ink = 'black', paper = '' }) {
  const table = tables.find((t) => t.store_id === storeId && t.format === format && t.currency === currency);
  if (!table) return null;
  const typed = String(pages ?? '').trim();
  if (!typed) return null; // nothing to work it out from: the calculator asks for the figure, the same way for every store
  if (!/^\d{1,5}$/.test(typed) || Number(typed) < 1) return { why: 'The number of pages has to be a whole number.' };
  const count = Number(typed) + (Number(typed) % 2); // a printed book has an even number of pages: an odd count is printed one up
  const kind = ink === 'black' && /groundwood/i.test(paper) && table.inks.groundwood ? 'groundwood' : ink;
  const bands = table.inks[kind];
  if (!bands) return { why: `The store does not print this format in ${ink}.` };
  const band = bands.find((b) => count >= b.from && count <= b.to);
  if (!band) return { why: `The store prints this format in ${ink} from ${bands[0].from} to ${bands.at(-1).to} pages.` };
  const size = trimInches(trim);
  const large = Boolean(size) && (size.width > Number(table.large_over.width) + 1e-9 || size.height > Number(table.large_over.height) + 1e-9);
  const [fixed, each] = (large ? band.large : band.regular).map(parseDecimal);
  const scale = Math.max(fixed.scale, each.scale);
  const lift = (a) => a.digits * 10n ** BigInt(scale - a.scale);
  const cost = { digits: lift(fixed) + lift(each) * BigInt(count), scale };
  const [f, e] = large ? band.large : band.regular;
  const sum = e === '0' ? `a flat ${f} for ${band.from} to ${band.to} pages` : `${f} + ${count} pages × ${e}`;
  const assumed = size ? '' : ' (no trim size given, so taken as a regular one)';
  return { cost, how: `${sum}; ${kind === 'groundwood' ? 'black ink on groundwood' : ink} ink, ${large ? 'large' : 'regular'} trim${assumed}`, source: table.source };
}

module.exports = { INKS, hasTable, printingCost, trimInches };
