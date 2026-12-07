'use strict';
// The words an account is described with. The first of each is its key in the library, the second is what a person reads.
const KINDS = [['store', 'Store'], ['marketing', 'Marketing'], ['business', 'Business'], ['other', 'Something else']];
const STATUSES = [['in-use', 'In use'], ['to-set-up', 'To set up'], ['paused', 'Paused'], ['closed', 'Closed']];
const PRIORITIES = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']];
const PERIODS = [['month', 'Every month'], ['year', 'Every year'], ['once', 'Once']];

module.exports = { KINDS, PERIODS, PRIORITIES, STATUSES };
