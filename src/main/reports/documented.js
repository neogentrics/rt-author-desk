'use strict';
// Readers for the reports a store describes column by column, built from that description and not yet checked on a real file (#67): Google Play
// Books' Sales Transaction report and Draft2Digital's detail report (docs/design/store-report-layouts.md). They treat rows, totals, currencies
// and matching as the other readers do. Columns are found by their headings, never by position, and a needed heading that is missing stops the
// import and names it. Each store says here only what is its own: its headings and what one row means.
const { LayoutError, fingerprinter } = require('./kdp');
const { amountOf, blank, cleaned, dateOrderOf, dayKey, findColumns, finerThan, quoted, readDate } = require('./common');
const { exponentOf, money, roundTo, toDecimalString, totals } = require('../../shared/money');

class DocumentedError extends LayoutError {
  constructor(sheet, message, missing = []) {
    super(sheet, missing, message);
    this.name = 'DocumentedError';
  }
}

const headingKey = (text) => String(text ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const takenOff = (amount, refund) => (amount && refund ? money(amount.minor < 0n ? amount.minor : -amount.minor, amount.currency) : amount);

function reader({ kind, report, telltale, columns, optional = {}, dateField, sale }) {
  return function read(workbook, { choices = {} } = {}) {
    let found = null;
    for (const sheet of workbook.sheets) {
      const index = sheet.rows.findIndex((row) => !blank(row.cells));
      if (index < 0) continue;
      const keys = new Set(sheet.rows[index].cells.map(headingKey));
      if (telltale.every((name) => keys.has(headingKey(name)))) { found = { sheet, index }; break; }
    }
    if (!found) return null;
    const { sheet, index } = found;
    const header = sheet.rows[index].cells;
    const { at, missing, twice } = findColumns(header, columns, headingKey);
    if (missing.length) throw new DocumentedError(sheet.name, `${report} has no column called ${quoted(missing)}. The store may have changed it. Until the app catches up, Match your columns can read it.`, missing);
    if (twice.length) throw new DocumentedError(sheet.name, `${report} has two columns called ${quoted(twice)}, so the app can't tell which to read.`);
    const extra = findColumns(header, optional, headingKey).at;
    const names = { ...optional, ...columns };
    const where = { ...extra, ...at };
    const cell = (cells, field) => (where[field] < 0 ? '' : String(cells[where[field]] ?? '').trim());
    const data = sheet.rows.slice(index + 1).filter((row) => !blank(row.cells) && cell(row.cells, dateField));
    if (!data.length) throw new DocumentedError(sheet.name, `There are no sales under the headings of this report, so there is nothing to import.`);
    const dates = dateOrderOf(data.map((row) => cell(row.cells, dateField)), choices.dateOrder, { report, refuse: (message) => new DocumentedError(sheet.name, message) });
    const rowsInFile = workbook.sheets.reduce((sum, s) => sum + s.rows.length, 0);
    const ask = dates.ask ? { payees: null, dateOrder: dates.ask } : null;
    if (!dates.order) return { kind, needs: ['date order'], ask, rowsInFile };

    const accounting = [];
    const account = (sheetName, row, outcome, reason) => accounting.push({ sheet: sheetName, row, outcome, ...(reason ? { reason } : {}) });
    for (const other of workbook.sheets) if (other !== sheet) for (const row of other.rows) account(other.name, row.number, 'not a sale', 'another sheet');
    const sales = [];
    const problems = [];
    let rounded = false;
    const print = fingerprinter(kind);

    sheet.rows.forEach((row, i) => {
      if (i <= index) { account(sheet.name, row.number, 'not a sale', i === index ? 'headings' : 'before the headings'); return; }
      if (blank(row.cells)) { account(sheet.name, row.number, 'not a sale', 'empty'); return; }
      if (!cell(row.cells, dateField)) { account(sheet.name, row.number, 'not a sale', 'no date: a total or a note'); return; }
      const amount = (field, currency, needed) => {
        const read_ = amountOf(cell(row.cells, field));
        if (read_.empty && !needed) return null;
        if (read_.empty) throw new Error(`"${names[field]}" is empty`);
        if (read_.problem) throw new Error(`"${names[field]}" isn't an amount the app can read: "${cell(row.cells, field)}"`);
        const places = exponentOf(currency);
        const exact = cleaned(read_.text, places);
        if (finerThan(exact, places)) rounded = true;
        return money(roundTo(exact, places), currency);
      };
      const currency = (field) => {
        const code = cell(row.cells, field).toUpperCase();
        try { exponentOf(code); } catch { throw new Error(`"${names[field]}" isn't a currency this app knows: "${cell(row.cells, field)}"`); }
        return code;
      };
      const whole = (field) => {
        const read_ = amountOf(cell(row.cells, field));
        if (read_.empty || read_.problem || !/^-?\d{1,9}(\.0+)?$/.test(read_.text)) throw new Error(`"${names[field]}" isn't a whole number: "${cell(row.cells, field)}"`);
        return Number(read_.text);
      };
      try {
        const date = readDate(cell(row.cells, dateField), dates.order);
        if (date.problem) throw new Error(`the date ${date.problem}`);
        const out = sale({ get: (field) => cell(row.cells, field), amount, currency, whole, takenOff });
        if (out.aside) { account(sheet.name, row.number, 'set aside', out.aside); return; }
        const { key, qty, refund, ...fields } = out;
        const net = refund ? -Math.abs(qty) : qty;
        sales.push({
          sheet: sheet.name, row: row.number, fingerprint: print([...key, dayKey(date.date)]), royaltyDate: date.date,
          unitsSold: Math.max(net, 0), unitsRefunded: Math.max(-net, 0), netUnits: net,
          offerPrice: null, cost: null, converted: null, paid: false, estimate: false, ...fields,
        });
        account(sheet.name, row.number, 'imported');
      } catch (error) {
        problems.push({ row: row.number, what: error.message });
      }
    });

    if (problems.length) {
      const first = problems.slice(0, 5).map((p) => `row ${p.row}: ${p.what}`).join('; ');
      throw new DocumentedError(sheet.name, `${problems.length > 5 ? `${problems.length} rows could not be read. The first: ` : 'A row could not be read: '}${first}.`);
    }
    // A later copy of an estimate that has since been confirmed replaces it. Anything else that disagrees keeps the one already here.
    for (const item of sales) {
      item.revise = (here) => {
        if (!item.estimate && here.estimate) {
          return { verdict: 'update', after: { royalty: item.royalty.minor.toString(), estimate: 0, units_sold: item.unitsSold, units_refunded: item.unitsRefunded, net_units: item.netUnits } };
        }
        return { verdict: here.royalty === item.royalty.minor.toString() ? 'same' : 'differs' };
      };
    }
    const counts = {};
    for (const item of accounting) counts[item.outcome] = (counts[item.outcome] ?? 0) + 1;
    const keys = new Set(accounting.map((item) => `${item.sheet}:${item.row}`));
    const notes = [`This reader was built from the store's description of its report and has not yet been checked on a real file. Compare the total shown with the store's own figure.`];
    const unsure = sales.filter((s) => s.estimate);
    if (unsure.length) notes.push(`${unsure.length === 1 ? 'One line is' : `${unsure.length} lines are`} not verified yet, so ${unsure.length === 1 ? 'it is' : 'they are'} kept as an estimate (${[...totals(unsure.map((s) => s.royalty)).values()].map((a) => `${toDecimalString(a)} ${a.currency}`).join(' and ')}). A later download that confirms ${unsure.length === 1 ? 'it' : 'them'} replaces the estimate.`);
    if (rounded) notes.push('Some amounts have more decimal places than the currency does. Each line is rounded once, so a total can differ from the store\'s by a few cents.');
    return {
      kind, sales, orders: [], pagesRead: [], payments: [], accounting, problems: [], ask, notes,
      totals: totals(sales.map((s) => s.royalty)), rowsInFile, accounted: keys.size, complete: keys.size === rowsInFile && accounting.length === rowsInFile, counts,
    };
  };
}

// Google Play Books: Reports, Custom reports, Sales Transaction. One row per sale; Publisher Revenue is taken to be in the currency the price
// is in, and Payment Amount in the currency Google pays in.
const readGoogle = reader({
  kind: 'google-sales', report: "Google Play's sales transaction report", dateField: 'date',
  telltale: ['Transaction Date', 'Publisher Revenue'],
  columns: {
    date: 'Transaction Date', id: 'Id', type: 'Type', qty: 'Qty', isbn: 'Primary ISBN', title: 'Title', author: 'Author',
    listCurrency: 'List Price Currency', listPrice: 'List Price', country: 'Country of Sale', revenue: 'Publisher Revenue',
  },
  optional: { preorder: 'Preorder', product: 'Product', payCurrency: 'Payment Currency', payment: 'Payment Amount' },
  sale({ get, amount, currency, whole, takenOff: off }) {
    // A preorder that is only held, or was called off, has not been charged.
    if (/^(authorized|canceled|cancelled)$/i.test(get('preorder'))) return { aside: `a preorder ${get('preorder').toLowerCase()}, not charged` };
    const type = get('type');
    if (!/^(sale|refund|promo code)$/i.test(type)) throw new Error(`"Type" should be Sale, Refund or Promo code, not "${type}"`);
    const refund = /^refund$/i.test(type);
    const inCurrency = currency('listCurrency');
    const qty = whole('qty');
    const isbn = get('isbn').replace(/^'/, '');
    return {
      key: [get('id'), type.toLowerCase(), isbn, String(Math.abs(qty))], qty, refund,
      title: get('title') || isbn, author: get('author'), storeId: isbn, marketplace: get('country'),
      royaltyType: /^promo code$/i.test(type) ? 'Promo code' : 'Royalty', transactionType: refund ? 'Refund' : 'Sale',
      listPrice: amount('listPrice', inCurrency, false), priceCurrency: inCurrency,
      royalty: off(amount('revenue', inCurrency, true), refund),
      converted: get('payment') ? off(amount('payment', currency('payCurrency'), true), refund) : null,
    };
  },
});

// Draft2Digital: My Reports, eBook, Print or Audiobook Raw Sales Data, See Details. Publisher Share is in US dollars. Only verified lines are money.
const readDraft2Digital = reader({
  kind: 'd2d-sales', report: "Draft2Digital's detail report", dateField: 'end',
  telltale: ['Title ID', 'Publisher Share USD'],
  columns: {
    start: 'Start Date', end: 'End Date', titleId: 'Title ID', title: 'Title', author: 'Primary Author', retailer: 'Retailer', nation: 'Nation',
    units: 'Net Unit Sales', share: 'Publisher Share USD', verified: 'Verified',
  },
  optional: { channel: 'Sales Channel', model: 'Sales Model', listPrice: 'List Price', rate: 'Royalty Rate' },
  sale({ get, amount, whole }) {
    const said = get('verified');
    const verified = /^(y|yes|true|1|x|verified|final)$/i.test(said);
    if (!verified && !/^(|n|no|false|0|estimate|estimated|unverified)$/i.test(said)) throw new Error(`"Verified" says "${said}", which the app doesn't know`);
    const qty = whole('units');
    return {
      key: [get('start'), get('titleId'), get('retailer'), get('channel'), get('model'), get('nation'), get('listPrice'), get('rate')], qty, refund: qty < 0,
      title: get('title') || get('titleId'), author: get('author'), storeId: get('titleId'), marketplace: [get('retailer'), get('nation')].filter(Boolean).join(', '),
      royaltyType: get('model') || 'Royalty', transactionType: qty < 0 ? 'Refund' : 'Sale',
      listPrice: get('listPrice') ? amount('listPrice', 'USD', false) : null,
      royalty: amount('share', 'USD', true), estimate: !verified,
    };
  },
});

module.exports = { DocumentedError, readDraft2Digital, readGoogle };
