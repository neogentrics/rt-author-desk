'use strict';
// The words the business checklist is described with, and the list it can start from. The first of each pair is its key in the
// library, the second is what a person reads.
const PHASES = [['decide', 'Decide'], ['set-up', 'Set up the business'], ['money', 'Money and tax'], ['stores', 'Stores and accounts'],
  ['readers', 'Website and readers'], ['other', 'Something else']];
const JOB_STATUSES = [['to-do', 'To do'], ['doing', 'Under way'], ['done', 'Done'], ['not-needed', 'Not needed']];
// A job that is finished with, one way or the other: nothing waits on it any more.
const CLOSED = ['done', 'not-needed'];

// A starting point for any author. It names the job and no more: what the law and the tax office ask for differs from place to
// place. `after` names earlier jobs in this list that come first.
const TEMPLATE = [
  { key: 'pen-name', phase: 'decide', title: 'Choose the name or names you write under' },
  { key: 'publisher', phase: 'decide', title: 'Decide the publisher name your books carry', after: ['pen-name'] },
  { key: 'form', phase: 'decide', title: 'Decide how the business is set up', notes: 'On your own, or as a company. An accountant or a small business adviser can tell you what each means where you live.' },
  { key: 'register', phase: 'set-up', title: 'Register the business or its trading name, if where you live asks for it', after: ['publisher', 'form'] },
  { key: 'tax-number', phase: 'money', title: 'Get a tax number for the business, if you need one', after: ['register'] },
  { key: 'bank', phase: 'money', title: 'Open a bank account kept only for the business', after: ['register'] },
  { key: 'records', phase: 'money', title: 'Decide how you will keep records and receipts' },
  { key: 'email', phase: 'set-up', title: 'Set up an email address for the business', after: ['publisher'] },
  { key: 'domain', phase: 'readers', title: 'Get a web address', after: ['pen-name'] },
  { key: 'website', phase: 'readers', title: 'Put up a website', after: ['domain'] },
  { key: 'mailing', phase: 'readers', title: 'Start a mailing list for readers', after: ['email'] },
  { key: 'isbns', phase: 'stores', title: 'Decide where your ISBNs come from, and get the ones you need', after: ['publisher'] },
  { key: 'stores', phase: 'stores', title: 'Open your store accounts', after: ['email', 'bank'] },
  { key: 'store-tax', phase: 'money', title: 'Fill in the tax details and payment details in each store', after: ['stores', 'tax-number'] },
  { key: 'copyright', phase: 'set-up', title: 'Find out whether to register your copyright, and how' },
  { key: 'taxes', phase: 'money', title: 'Note when your taxes are due' },
];

module.exports = { CLOSED, JOB_STATUSES, PHASES, TEMPLATE };
