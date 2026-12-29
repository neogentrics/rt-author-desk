'use strict';
// Bringing direct sales in from a CSV file. Step one: which column is which. Step two: which book and edition each product is, and the
// sales that would be added. Nothing changes until the last button.
(() => {
  const { h } = AD;
  const OUTCOME = { new: 'Will be added', already: 'Already in your sales', unmatched: 'Left out', problem: "Can't be used" };

  AD.importSales = async () => {
    let picked;
    try {
      const result = await window.desk.pickSalesFile();
      if (!result.ok) throw new Error(result.message);
      picked = result.value;
    } catch (problem) {
      AD.toast(problem.message);
      return;
    }
    if (!picked) return;
    const data = await AD.call('selling');
    openDialog(picked, data);
  };

  function openDialog(file, data) {
    const state = { step: 1, mapping: { ...file.guess }, options: { amountIs: file.amountIs, decimal: '.', currency: data.currency, paidBy: 'online', eventId: '' }, matches: {}, plan: null, busy: false, error: '' };
    const body = h('div', { class: 'import-body' });
    const dialog = AD.dialog('Bring in sales', body, { wide: true, sticky: true });
    dialog.classList.add('import-dialog');

    const args = () => ({ id: file.id, mapping: state.mapping, options: state.options, matches: state.matches });
    const draw = () => {
      const parts = (state.step === 1 ? stepOne() : stepTwo()).filter(Boolean);
      body.replaceChildren(...parts, ...(state.error ? [h('p', { class: 'error', role: 'alert' }, state.error)] : []));
    };
    const fail = (problem) => { state.error = problem.message; state.busy = false; draw(); };
    const cancel = () => h('button', { type: 'button', 'data-dismiss': true, onclick: () => dialog.close() }, 'Cancel');

    const pick = (id, label, value, choices, change, help) => h('div', { class: 'field' }, h('label', { for: id }, label),
      h('select', { id, onchange: (e) => change(e.target.value) }, choices.map(([v, text]) => h('option', { value: v, selected: value === v }, text))),
      help ? h('p', { class: 'help' }, help) : null);

    // ---- Step one: which column is which ----
    function stepOne() {
      const choose = (key) => h('select', { id: `col-${key}`, onchange: (e) => { state.mapping[key] = e.target.value === '' ? null : Number(e.target.value); state.error = ''; draw(); } },
        h('option', { value: '' }, '(not in the file)'),
        file.headers.map((name, at) => h('option', { value: String(at), selected: state.mapping[key] === at }, name)));
      const sample = (key) => {
        const at = state.mapping[key];
        if (at == null) return h('span', { class: 'note' }, '');
        const values = file.sample.map((row) => row[at]).filter(Boolean).slice(0, 3);
        return h('span', { class: 'note' }, values.length ? values.join(' · ') : 'empty in the first rows');
      };
      const currency = h('input', { id: 'opt-currency', value: state.options.currency, maxlength: '3', oninput: (e) => { state.options.currency = e.target.value; } });
      return [
        h('p', { class: 'hint' }, `${file.fileName} has ${AD.plural(file.rowCount, 'row')}. Show the app which column holds what. It has made a guess, so just correct anything that's wrong.`),
        h('div', { class: 'tablewrap' }, h('table', null,
          h('thead', null, h('tr', null, ['In the app', 'Column in your file', 'What it holds'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, file.fields.map((f) => h('tr', null,
            h('th', { scope: 'row' }, f.label, f.required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
            h('td', null, choose(f.key)), h('td', null, sample(f.key))))))),
        h('div', { class: 'stack' },
          pick('opt-amount', 'The money in each row is', state.options.amountIs, [['total', 'What the whole row came to'], ['each', 'The price of one copy']], (v) => { state.options.amountIs = v; }),
          pick('opt-decimal', 'Amounts are written', state.options.decimal, [['.', 'Like 1,234.50'], [',', 'Like 1.234,50']], (v) => { state.options.decimal = v; }),
          h('div', { class: 'field' }, h('label', { for: 'opt-currency' }, 'Currency, where the file says none'), currency),
          pick('opt-paid', 'Paid by, where the file says nothing', state.options.paidBy, data.paidBy, (v) => { state.options.paidBy = v; }),
          data.events.length ? pick('opt-event', 'All these were sold at', state.options.eventId, [['', '(no event)'], ...data.events.map((e) => [e.id, e.name])], (v) => { state.options.eventId = v; }) : null),
        h('div', { class: 'actions' }, cancel(),
          h('button', { type: 'button', class: 'primary', disabled: state.busy, onclick: check }, 'Check what it found')),
      ];
    }

    async function check() {
      state.busy = true;
      state.error = '';
      try {
        state.plan = await AD.call('planSalesImport', args());
        state.step = 2;
        state.busy = false;
        draw();
      } catch (problem) { fail(problem); }
    }

    async function replan() {
      try {
        state.plan = await AD.call('planSalesImport', args());
        state.error = '';
        draw();
      } catch (problem) { fail(problem); }
    }

    // ---- Step two: what it understood ----
    function stepTwo() {
      const plan = state.plan;
      const n = plan.counts;
      const waiting = plan.ask && !plan.ask.chosen;
      const out = [h('p', null, h('strong', null, `${AD.plural(n.new, 'sale')} will be added${plan.totals.length ? `, ${plan.totals.join(' and ')}` : ''}.`), ' ',
        [n.already && `${n.already} already in your sales`, n.unmatched && `${n.unmatched} with no edition chosen`, n.problem && `${n.problem} can't be used`].filter(Boolean).join(', '))];

      if (plan.ask) {
        out.push(h('div', { class: waiting ? 'card check' : 'card' },
          pick('opt-date', `A date such as ${plan.ask.example} means`, plan.ask.chosen ?? '', [...(waiting ? [['', '(choose)']] : []), ['month-first', 'The month comes first'], ['day-first', 'The day comes first']], (v) => { state.options.dateOrder = v; replan(); })));
      }

      if (plan.products.length) {
        const choices = [{ value: '', label: '(leave out)' }, ...plan.editions];
        out.push(h('h3', null, 'What was sold'),
          h('div', { class: 'tablewrap' }, h('table', null,
            h('thead', null, h('tr', null, ['In your file', 'Book and edition here'].map((t) => h('th', { scope: 'col' }, t)))),
            h('tbody', null, plan.products.map((p) => h('tr', { class: p.editionId || p.leftOut ? '' : 'attention' },
              h('td', null, p.name, p.format ? ` (${p.format})` : '', h('span', { class: 'note' }, ` · ${AD.plural(p.rows, 'row')}`)),
              h('td', null, h('select', { 'aria-label': `Which edition "${p.name}" is`, onchange: (e) => { state.matches[p.key] = e.target.value; replan(); } },
                choices.map((c) => h('option', { value: c.value, selected: p.editionId === c.value }, c.label))))))))));
      }

      out.push(h('h3', null, 'The sales'),
        h('div', { class: 'tablewrap import-list' }, h('table', null,
          h('thead', null, h('tr', null, ['Row', 'Date', 'Sold', 'Copies', 'Money', 'What happens'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, plan.rows.map((r) => h('tr', { class: r.outcome === 'new' ? '' : 'skipped' },
            h('td', { class: 'num' }, r.row), h('td', { class: 'nowrap' }, r.date), h('td', null, r.edition || r.product), h('td', { class: 'num' }, r.units ?? ''), h('td', { class: 'num mono' }, r.amount),
            h('td', null, OUTCOME[r.outcome], r.reason && r.outcome !== 'already' ? h('div', { class: 'note' }, r.reason) : null)))))),
        plan.more ? h('p', { class: 'note' }, `…and ${AD.plural(plan.more, 'more row')}, which follow the same rules.`) : null);

      out.push(h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => { state.step = 1; state.error = ''; draw(); } }, 'Back'),
        cancel(),
        h('button', { type: 'button', class: 'primary', disabled: !n.new || waiting || state.busy, onclick: accept }, n.new ? `Bring in ${AD.plural(n.new, 'sale')}` : 'Nothing to bring in')));
      return out;
    }

    async function accept() {
      state.busy = true;
      try {
        const done = await AD.call('acceptSalesImport', args());
        dialog.close();
        AD.toast(`Brought in ${AD.plural(done.counts.sales, 'sale')}. You can undo it from Direct sales.`);
        location.hash = '#/selling';
        AD.refresh();
      } catch (problem) { fail(problem); }
    }

    draw();
  }

  // The imports so far, on the Direct sales page, each with a way to take it back.
  AD.salesImportsCard = async () => {
    const list = (await AD.call('salesImports')).filter((i) => i.status === 'accepted');
    if (!list.length) return null;
    return h('section', { class: 'card', 'aria-labelledby': 'sales-imports-h' }, h('h2', { id: 'sales-imports-h' }, 'Sales you brought in'),
      h('ul', { class: 'list' }, list.map((i) => h('li', { class: 'row' },
        h('span', null, h('strong', null, i.fileName || 'A file'), h('span', { class: 'note' }, ` · ${AD.longDate(i.on)} · ${AD.plural(i.counts.sales, 'sale')}`)),
        h('button', { class: 'small', 'aria-label': `Undo bringing in ${i.fileName || 'this file'}`, onclick: async () => {
          if (!(await AD.confirm(`This takes back the ${AD.plural(i.counts.sales, 'sale')} from ${i.fileName || 'this file'}. A sale you've changed since is left alone.`, 'Undo the import'))) return;
          try {
            const result = await AD.call('undoSalesImport', { id: i.id });
            AD.toast(`Took back ${AD.plural(result.removed, 'sale')}.${result.kept ? ` Kept ${AD.plural(result.kept, 'sale')} you've changed since.` : ''}`);
            AD.refresh();
          } catch (problem) { AD.toast(problem.message); }
        } }, 'Undo')))));
  };
})();
