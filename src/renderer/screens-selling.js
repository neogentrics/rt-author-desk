'use strict';
// Direct sales: events, sales the stores don't see, and the stock of printed copies.
(() => {
  const { h } = AD;
  const choices = (pairs) => pairs.map(([value, label]) => ({ value, label }));
  const money = () => [
    { name: 'amount', label: 'Amount', placeholder: '12.99' },
    { name: 'currency', label: 'Currency', placeholder: 'USD' },
  ];
  // A cost typed with no currency touched goes with the one shown beside it.
  const send = (call, values) => (fields) => AD.call(call, 'amount' in fields && !('currency' in fields) && values.currency ? { ...fields, currency: values.currency } : fields);
  const editionField = (data, printOnly) => ({ name: 'edition_id', label: 'Book and edition', type: 'select', required: true, blank: '(choose)', options: data.editions.filter((e) => !printOnly || e.print).map((e) => ({ value: e.id, label: e.label })) });

  async function open(options) {
    if (await AD.form(options)) AD.refresh();
  }

  function editEvent(data, event) {
    const values = event ? { ...event, amount: event.amount_typed, currency: event.currency ?? data.currency } : { held_on: data.today, currency: data.currency };
    open({
      title: event ? 'Edit the event' : 'Add an event',
      values,
      fields: [
        { name: 'name', label: 'Name of the event', required: true },
        { name: 'held_on', label: 'Date', type: 'date', required: true },
        { name: 'place', label: 'Place' },
        { ...money()[0], label: 'What it cost to go' },
        money()[1],
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ],
      onSubmit: send('saveEvent', values),
    });
  }

  function editSale(data, sale) {
    const values = sale ? { ...sale, amount: sale.amount_typed } : { sold_on: data.today, currency: data.currency, units: 1, paid_by: 'cash' };
    open({
      title: sale ? 'Edit the sale' : 'Add a sale',
      values,
      fields: [
        editionField(data, false),
        { name: 'units', label: 'Copies', type: 'number', required: true },
        { ...money()[0], label: 'Money taken, in all', required: true },
        { ...money()[1], required: true },
        { name: 'sold_on', label: 'Date', type: 'date', required: true },
        { name: 'paid_by', label: 'Paid by', type: 'select', blank: '(choose)', options: choices(data.paidBy) },
        { name: 'event_id', label: 'At the event', type: 'select', blank: '(none)', options: data.events.map((e) => ({ value: e.id, label: e.name })) },
        { name: 'notes', label: 'Notes' },
      ],
      onSubmit: send('saveSale', values),
    });
  }

  function editCopies(data, move) {
    const values = move ? { ...move, amount: move.amount_typed, currency: move.currency ?? data.currency } : { moved_on: data.today, currency: data.currency, kind: 'bought' };
    open({
      title: move ? 'Edit the copies' : 'Add copies',
      hint: 'Sales are not typed here: add them as a sale, and the stock goes down by itself.',
      values,
      fields: [
        { name: 'kind', label: 'What happened', type: 'select', required: true, blank: '(choose)', options: choices(data.copyKinds) },
        editionField(data, true),
        { name: 'units', label: 'Copies', type: 'number', required: true },
        { ...money()[0], label: 'What they cost, in all', help: 'For copies bought: with postage and tax.' },
        money()[1],
        { name: 'moved_on', label: 'Date', type: 'date', required: true },
        { name: 'notes', label: 'Notes' },
      ],
      onSubmit: send('saveCopies', values),
    });
  }

  async function remove(call, id, what) {
    if (await AD.confirm(`Move ${what} to the Trash? It waits there for 30 days.`)) AD.act(() => AD.call(call, { id }), 'Moved to the Trash.');
  }

  const actions = (what, edit, bin) => h('span', { class: 'row start' },
    h('button', { class: 'small', 'aria-label': `Edit ${what}`, onclick: edit }, 'Edit'),
    h('button', { class: 'small', 'aria-label': `Remove ${what}`, onclick: bin }, 'Remove'));
  const section = (id, title, items) => (items.length ? h('section', { class: 'card', 'aria-labelledby': id }, h('h2', { id }, title), h('ul', { class: 'list' }, items)) : null);
  const note = (...parts) => h('p', { class: 'note' }, parts.filter(Boolean).join(' · '));

  AD.routes.selling = async () => {
    const data = await AD.call('selling');
    const buttons = () => h('span', { class: 'row start' },
      h('button', { class: 'primary', onclick: () => editSale(data, null) }, 'Add a sale'),
      h('button', { onclick: () => editEvent(data, null) }, 'Add an event'),
      h('button', { onclick: () => editCopies(data, null) }, 'Add copies'),
      h('button', { onclick: () => AD.importSales() }, 'Bring in sales from a file…'));
    const out = [
      h('div', { class: 'row' }, h('h1', null, 'Direct sales'), buttons()),
      h('p', { class: 'lead' }, 'Sales at signings, tables and your own site, the events you go to, and the printed copies you hold. The money is counted in Profit.'),
    ];
    if (!data.events.length && !data.sales.length && !data.moves.length) {
      out.push(AD.emptyCard('Nothing sold in person yet', 'Add the copies you have bought, an event you are going to, or a sale you made yourself.', buttons()));
      out.push(await AD.salesImportsCard());
      return out;
    }
    if (data.stock.length) {
      out.push(h('section', { class: 'card accent', 'aria-labelledby': 'stock' }, h('h2', { id: 'stock' }, 'Copies on hand'),
        h('div', { class: 'tablewrap' }, h('table', null,
          h('thead', null, h('tr', null, ['Edition', 'Bought', 'Sold', 'Given away', 'Lost', 'On hand', 'Each cost'].map((name, i) => h('th', { scope: 'col', class: i ? 'num' : null }, name)))),
          h('tbody', null, data.stock.map((s) => h('tr', null, h('th', { scope: 'row' }, s.edition),
            [s.bought, s.sold, s.given, s.lost].map((n) => h('td', { class: 'num mono' }, String(n))),
            h('td', { class: 'num mono' }, h('strong', null, String(s.on_hand)), s.on_hand < 0 ? h('span', { class: 'note' }, ' more gone than bought') : null),
            h('td', { class: 'num mono' }, s.each.join(' and ')))))))));
    }
    out.push(section('events', 'Events', data.events.map((event) => h('li', null,
      h('div', { class: 'row' }, h('span', null, h('strong', null, event.name)), actions(event.name, () => editEvent(data, event), () => remove('removeEvent', event.id, `"${event.name}"`))),
      note(AD.longDate(event.held_on), event.place, event.cost_shown && `Cost ${event.cost_shown}`, event.copies && `${AD.plural(event.copies, 'copy', 'copies')} sold, ${event.taken.join(' and ')} taken`),
      event.notes ? h('p', null, event.notes) : null))));
    out.push(section('sales', 'Sales', data.sales.map((sale) => h('li', null,
      h('div', { class: 'row' }, h('span', null, h('strong', { class: 'mono' }, sale.amount_shown), ` · ${sale.units} × ${sale.edition}`),
        actions(`the sale of ${sale.amount_shown}`, () => editSale(data, sale), () => remove('removeSale', sale.id, 'this sale'))),
      note(AD.longDate(sale.sold_on), sale.paid_by_label, sale.event, sale.notes)))));
    out.push(section('moves', 'Copies bought, given and lost', data.moves.map((move) => h('li', null,
      h('div', { class: 'row' }, h('span', null, h('strong', null, `${move.kind_label}: ${move.units}`), ` × ${move.edition}`),
        actions(`${move.kind_label.toLowerCase()} ${move.units}`, () => editCopies(data, move), () => remove('removeCopies', move.id, 'this entry'))),
      note(AD.longDate(move.moved_on), move.amount_shown, move.notes)))));
    out.push(await AD.salesImportsCard());
    return out;
  };
})();
