'use strict';
// The words campaigns and audience counts are described with, and the columns looked for in an ad report or a list of counts.
// The first of each pair is its key in the library.
const CHANNELS = [['ad', 'Paid ads'], ['promotion', 'Promotion site or newsletter'], ['deal', 'Price deal'], ['other', 'Something else']];
const MEASURES = ['Mailing list', 'Followers', 'Downloads'];

// `names` are headings these files commonly use, written plainly. Only the ones marked required must be matched.
const SPEND_FIELDS = [
  { key: 'date', label: 'Date', required: true, names: ['date', 'day', 'start date', 'reporting starts', 'month'] },
  { key: 'spend', label: 'What was spent', required: true, names: ['spend', 'cost', 'amount spent', 'total cost', 'amount'] },
  { key: 'clicks', label: 'Clicks', names: ['clicks', 'link clicks'] },
  { key: 'views', label: 'Views or impressions', names: ['impressions', 'views'] },
  { key: 'name', label: 'Campaign name in the report', names: ['campaign name', 'campaign'] },
  { key: 'currency', label: 'Currency', names: ['currency', 'currency code'] },
];
const COUNT_FIELDS = [
  { key: 'date', label: 'Date', required: true, names: ['date', 'day', 'month'] },
  { key: 'total', label: 'The number', required: true, names: ['total', 'subscribers', 'followers', 'count', 'downloads', 'total subscribers', 'total followers'] },
];

module.exports = { CHANNELS, COUNT_FIELDS, MEASURES, SPEND_FIELDS };
