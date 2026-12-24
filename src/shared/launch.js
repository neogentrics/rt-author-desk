'use strict';
// The words launch plans and listing kits are described with, and the plan a launch can start from. The first of each pair is
// its key in the library.

// In the order they are shown when something is late: the cover is the usual hold-up, so it comes first.
const TASK_KINDS = [['cover', 'Cover'], ['files', 'Final files'], ['proof', 'Proofs'], ['preorder', 'Pre-order'], ['listing', 'Listing'], ['promo', 'Telling readers'], ['other', 'Something else']];

// Days before the release. A negative number is after it. It is a starting point: every author changes it to suit.
const STARTER_PLAN = [
  { kind: 'cover', days_before: 90, title: 'Cover ordered from the designer, or started' },
  { kind: 'files', days_before: 60, title: 'Manuscript finished and edited' },
  { kind: 'cover', days_before: 45, title: 'Cover finished, front and full wrap' },
  { kind: 'listing', days_before: 40, title: 'Description, keywords and categories written' },
  { kind: 'preorder', days_before: 35, title: 'Pre-order set up in each store that takes one' },
  { kind: 'proof', days_before: 30, title: 'Printed proof ordered' },
  { kind: 'proof', days_before: 16, title: 'Printed proof checked and approved' },
  { kind: 'files', days_before: 10, title: 'Final files uploaded to every store' },
  { kind: 'promo', days_before: 7, title: 'Readers told: mailing list and social posts ready' },
  { kind: 'other', days_before: -3, title: 'Every listing checked on the store itself' },
];

// Limits a store is known to set, by the store's name. Only what the store or distributor says in its own help is filled in
// (looked up 23 December 2026); everything else is left for the author to type. They can be changed, since stores change them.
const KNOWN_LIMITS = [
  { name: /amazon|kdp|kindle/i, description_chars: 4000, keywords_count: 7 },
  { name: /ingram/i, keywords_chars: 500 },
];

module.exports = { KNOWN_LIMITS, STARTER_PLAN, TASK_KINDS };
