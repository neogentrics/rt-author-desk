'use strict';
// Costs and profit: what each book earned, less what it cost, and the list of costs typed in.
(() => {
  const { h } = AD;
  const choices = (pairs) => pairs.map(([value, label]) => ({ value, label }));
  // How the figures are looked at. Kept while the app is open; the split is remembered for next time.
  let year = null;
  const split = () => localStorage.getItem('costSplit') || 'none';
  const monthName = (month) => new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  async function edit(data, kind, cost) {
    const income = (cost?.kind ?? kind) === 'income';
    const values = cost
      ? { ...cost, amount: cost.amount_typed, for: cost.book_id ? `book:${cost.book_id}` : cost.series_id ? `series:${cost.series_id}` : null }
      : { kind, spent_on: data.today, currency: data.currency };
    const targets = [
      ...data.bookChoices.map((b) => ({ value: `book:${b.id}`, label: b.title })),
      ...data.seriesChoices.map((s) => ({ value: `series:${s.id}`, label: `The series ${s.name}` })),
    ];
    const saved = await AD.form({
      title: income ? (cost ? 'Edit money received' : 'Add money received') : (cost ? 'Edit the cost' : 'Add a cost'),
      hint: income ? 'Only for money your sales reports do not show. Anything already in a report would be counted twice.' : undefined,
      values,
      fields: [
        { name: 'amount', label: 'Amount', required: true, placeholder: '12.99' },
        { name: 'currency', label: 'Currency', required: true, placeholder: 'USD' },
        { name: 'spent_on', label: income ? 'Received on' : 'Paid on', type: 'date', required: true },
        { name: 'category', label: 'Kind', type: 'select', blank: '(choose)', options: choices(income ? data.incomeCategories : data.costCategories) },
        { name: 'for', label: 'For', type: 'select', blank: 'The whole business', options: targets },
        { name: 'description', label: 'What it was' },
      ],
      onSubmit: (fields) => {
        const { for: target, ...rest } = fields;
        if (!cost) rest.kind = kind;
        if (target !== undefined) {
          const [type, id] = (target ?? ':').split(':');
          rest.book_id = type === 'book' ? id : null;
          rest.series_id = type === 'series' ? id : null;
        }
        return AD.call('saveCost', rest);
      },
    });
    if (saved) AD.refresh();
  }

  async function remove(cost) {
    if (await AD.confirm(`Move this ${cost.kind === 'income' ? 'entry' : 'cost'} of ${cost.amount_shown} to the Trash? It waits there for 30 days.`)) AD.act(() => AD.call('removeCost', { id: cost.id }), 'Moved to the Trash.');
  }

  async function receipt(cost, action) {
    const answer = await window.desk.receipt(cost.id, action);
    if (!answer.ok) AD.toast(answer.message);
    else if (answer.value) AD.refresh();
  }

  const table = (caption, first, items, breaks) => h('div', { class: 'tablewrap' }, h('table', null,
    h('caption', { class: 'note' }, caption),
    h('thead', null, h('tr', null, [first, 'Sales', 'Other money', 'Costs', 'Profit', breaks ? 'Broke even' : null].filter(Boolean)
      .map((name, i) => h('th', { scope: 'col', class: i && name !== 'Broke even' ? 'num' : null }, name)))),
    h('tbody', null, items.flatMap((item) => item.rows.map((row, i) => h('tr', null,
      h('th', { scope: 'row' }, i ? `${item.title} (${row.currency})` : item.title),
      h('td', { class: 'num mono' }, row.earned),
      h('td', { class: 'num mono' }, row.other),
      h('td', { class: 'num mono' }, row.costs),
      h('td', { class: 'num mono' }, h('strong', null, row.profit), row.loss ? h('span', { class: 'note' }, ' loss') : null),
      breaks ? h('td', null, row.broke_even ? monthName(row.broke_even) : '') : null))))));

  const costItem = (data, cost) => h('li', null,
    h('div', { class: 'row' },
      h('span', null, h('strong', { class: 'mono' }, cost.amount_shown), ` · ${cost.category_label} · ${cost.for_label}`,
        cost.kind === 'income' ? [' ', h('span', { class: 'chip' }, 'Received')] : null),
      h('span', { class: 'row start' },
        cost.receipt
          ? [h('button', { class: 'small', 'aria-label': `Show the receipt for ${cost.amount_shown}`, onclick: () => receipt(cost, 'show') }, 'Show receipt'),
            h('button', { class: 'small', 'aria-label': `Detach the receipt for ${cost.amount_shown}`, onclick: () => receipt(cost, 'remove') }, 'Detach')]
          : h('button', { class: 'small', 'aria-label': `Attach a receipt for ${cost.amount_shown}`, onclick: () => receipt(cost, 'choose') }, 'Attach receipt'),
        h('button', { class: 'small', 'aria-label': `Edit ${cost.amount_shown}`, onclick: () => edit(data, cost.kind, cost) }, 'Edit'),
        h('button', { class: 'small', 'aria-label': `Remove ${cost.amount_shown}`, onclick: () => remove(cost) }, 'Remove'))),
    h('p', { class: 'note' }, [AD.longDate(cost.spent_on), cost.description, cost.receipt_name && `Receipt: ${cost.receipt_name}`].filter(Boolean).join(' · ')));

  AD.routes.profit = async () => {
    const data = await AD.call('profit', { year, split: split() });
    const { profit } = data;
    const buttons = () => h('span', { class: 'row start' },
      h('button', { class: 'primary', onclick: () => edit(data, 'cost', null) }, 'Add a cost'),
      h('button', { onclick: () => edit(data, 'income', null) }, 'Add money received'));
    const out = [
      h('div', { class: 'row' }, h('h1', null, 'Costs and profit'), buttons()),
      h('p', { class: 'lead' }, 'What your sales reports say each book earned, plus other money you type in, less what it cost. Currencies are never added together.'),
    ];
    if (!profit.totals.length && !data.costs.length && year === null) {
      out.push(AD.emptyCard('Nothing to add up yet', 'Add what your books have cost: covers, editing, advertising. Earnings come from the sales reports you bring in on the Money screen.', buttons()));
      return out;
    }
    const pick = (id, name, value, options, onchange) => h('span', { class: 'field' }, h('label', { for: id }, name),
      h('select', { id, onchange: (event) => { onchange(event.target.value); AD.refresh(); } },
        options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label))));
    out.push(h('div', { class: 'row start' },
      pick('profit-year', 'Year', year ?? '', [{ value: '', label: 'All years' }, ...profit.years.map((y) => ({ value: y, label: y }))], (v) => { year = v || null; }),
      pick('profit-split', 'Costs for a series or the whole business', profit.split, choices(data.splits), (v) => localStorage.setItem('costSplit', v))));
    if (year !== null) {
      out.push(h('p', { class: 'row start' }, h('button', { onclick: async () => {
        const answer = await window.desk.saveYearEnd(year);
        if (!answer.ok) AD.toast(answer.message);
        else if (answer.value) AD.toast(`Saved as ${answer.value}.`);
      } }, `Save the ${year} summary as a spreadsheet file`)));
    }
    const whole = profit.totals.map((t) => ({ title: t.currency, rows: [t] }));
    if (!whole.length) out.push(h('section', { class: 'card' }, h('p', null, 'Nothing was earned or spent in that year.')));
    else out.push(h('section', { class: 'card accent', 'aria-labelledby': 'whole' }, h('h2', { id: 'whole' }, 'The whole business'), table('All money in and out', 'Currency', whole, false)));
    if (profit.books.length) out.push(h('section', { class: 'card', 'aria-labelledby': 'by-book' }, h('h2', { id: 'by-book' }, 'By book'), table('Each book', 'Book', profit.books, year === null)));
    if (profit.series.length) out.push(h('section', { class: 'card', 'aria-labelledby': 'by-series' }, h('h2', { id: 'by-series' }, 'By series'), table('Each series', 'Series', profit.series, year === null)));
    if (profit.loose.length) {
      out.push(h('section', { class: 'card', 'aria-labelledby': 'loose' }, h('h2', { id: 'loose' }, 'Not counted against any one book'),
        table('Shared costs kept apart, and sales not matched to a book', 'Currency', profit.loose.map((t) => ({ title: t.currency, rows: [t] })), false)));
    }
    if (data.readThrough.length && year === null) {
      out.push(h('section', { class: 'card', 'aria-labelledby': 'read-through' }, h('h2', { id: 'read-through' }, 'Read-through'),
        h('p', { class: 'note' }, 'Copies sold of each book in a series, beside the first. It compares totals: it cannot follow one reader.'),
        data.readThrough.map((series) => h('div', null, h('h3', null, series.name),
          h('ul', { class: 'list' }, series.books.map((b) => h('li', null, h('strong', null, `${b.number}. ${b.title}`), ` · ${AD.plural(b.units, 'copy', 'copies')} · ${b.percent}%`)))))));
    }
    out.push(h('p', { class: 'note' }, 'Sales figures are the stores’ estimates from their reports. Page reads and sales the reports do not show count only if you add them as money received. This is not tax advice.'));
    const shownCosts = data.costs.filter((c) => year === null || c.spent_on.startsWith(`${year}-`));
    if (shownCosts.length) {
      out.push(h('section', { class: 'card', 'aria-labelledby': 'entries' }, h('h2', { id: 'entries' }, 'What you have typed in'),
        h('ul', { class: 'list' }, shownCosts.map((cost) => costItem(data, cost)))));
    }
    return out;
  };
})();
