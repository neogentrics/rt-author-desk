'use strict';
// The words a cost, or other money received, is described with. The first of each pair is its key in the library, the second is
// what a person reads.
const COST_CATEGORIES = [['cover', 'Cover'], ['editing', 'Editing'], ['formatting', 'Formatting'], ['narration', 'Narration'],
  ['advertising', 'Advertising'], ['isbn', 'ISBNs'], ['software', 'Software and subscriptions'], ['website', 'Website'],
  ['copies', 'Author copies'], ['events', 'Events'], ['travel', 'Travel'], ['fees', 'Fees'], ['other', 'Something else']];
// Money the sales reports don't show.
const INCOME_CATEGORIES = [['page-reads', 'Page reads'], ['direct', 'Direct sales'], ['licensing', 'Rights and licensing'],
  ['other-income', 'Other money received']];
// How a cost that isn't for one book is shared out.
const SPLITS = [['none', 'Keep them apart'], ['equal', 'Split equally between the books'], ['earnings', 'Split by what each book earned']];

module.exports = { COST_CATEGORIES, INCOME_CATEGORIES, SPLITS };
