'use strict';
// A cost as a person types it, read the way a price is. Accounts and the business checklist both keep one.
const { CatalogError } = require('./catalog');
const { MoneyError, money, parseTypedMoney, toDecimalString } = require('../shared/money');

// `fields` is what was typed now, `existing` the record as it was. Worked out again from the written amount, because the smallest
// unit differs between currencies (yen have none). Gives { cost, currency }, both null when there is no cost.
function readCost(fields, existing) {
  const before = existing?.cost == null ? '' : toDecimalString(money(BigInt(existing.cost), existing.currency));
  const amount = String(('amount' in fields ? fields.amount : before) ?? '').trim();
  if (!amount) return { cost: null, currency: null };
  const currency = String(('currency' in fields ? fields.currency : existing?.currency) ?? '').trim().toUpperCase();
  if (!currency) throw new CatalogError('Which currency is the cost in? Use its three-letter code, such as USD, GBP or EUR.');
  let cost;
  try {
    cost = parseTypedMoney(amount, currency);
  } catch (error) {
    if (!(error instanceof MoneyError)) throw error;
    if (/currency/i.test(error.message)) throw new CatalogError(`${currency} isn't a currency this app knows. Use its three-letter code, such as USD, GBP or EUR.`);
    if (error.why) throw new CatalogError(error.message);
    throw new CatalogError(`"${amount}" isn't an amount. Write it such as 12.99.`);
  }
  if (cost.minor < 0n) throw new CatalogError("A cost can't be below zero.");
  return { cost: cost.minor.toString(), currency };
}

module.exports = { readCost };
