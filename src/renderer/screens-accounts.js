'use strict';
// Accounts: every service the business uses, what it costs and when it renews. No passwords: those wait for the vault.
(() => {
  const { h } = AD;
  const choices = (pairs) => pairs.map(([value, label]) => ({ value, label }));
  const every = { month: ' a month', year: ' a year', once: ' once' };

  // The form for a new account and for one being changed. A blank choice is null to the form, so it is given as null.
  async function edit(data, account) {
    const values = account
      ? { ...account, priority: account.priority || null, period: account.period || null, currency: account.currency ?? data.currency }
      : { status: 'in-use', currency: data.currency };
    const saved = await AD.form({
      title: account ? 'Edit the account' : 'Add an account',
      hint: 'Only the name and the kind are needed. Do not put a password anywhere here.',
      values,
      fields: [
        { name: 'name', label: 'Name of the service', required: true },
        { name: 'kind', label: 'Kind', type: 'select', required: true, blank: '(choose)', options: choices(data.kinds) },
        { name: 'purpose', label: 'What it is for' },
        { name: 'status', label: 'Status', type: 'select', required: true, blank: '(choose)', options: choices(data.statuses) },
        { name: 'priority', label: 'Priority', type: 'select', blank: '(none)', options: choices(data.priorities) },
        { name: 'store_id', label: 'Store it belongs to', type: 'select', blank: '(none)', options: AD.options(data.stores, (s) => s.name) },
        { name: 'login_email', label: 'Login email' },
        { name: 'account_number', label: 'Account number' },
        { name: 'plan', label: 'Plan' },
        { name: 'amount', label: 'Cost', placeholder: '12.99', help: 'Leave it empty if it is free or you do not know.' },
        { name: 'currency', label: 'Currency', placeholder: 'USD' },
        { name: 'period', label: 'How often it is paid', type: 'select', blank: '(not set)', options: choices(data.periods) },
        { name: 'renews_on', label: 'Renews on', type: 'date' },
        { name: 'notes', label: 'Notes', type: 'textarea', help: 'Not for passwords or security answers. The locked vault for those is not built yet.' },
      ],
      // Editing sends only what changed, so a cost typed in goes with the currency shown beside it.
      onSubmit: (fields) => AD.call('saveAccount', 'amount' in fields && !('currency' in fields) && values.currency ? { ...fields, currency: values.currency } : fields),
    });
    if (saved) AD.refresh();
  }

  async function renewed(account) {
    const saved = await AD.form({
      title: `Renewed: ${account.name}`,
      hint: 'When does it renew next? Check the date against the service.',
      values: { renews_on: account.renewal.next },
      fields: [{ name: 'renews_on', label: 'Next renewal', type: 'date', required: true }],
      onSubmit: ({ renews_on: day }) => AD.call('saveAccount', { id: account.id, renews_on: day }),
    });
    if (saved) AD.refresh();
  }

  async function remove(account) {
    if (await AD.confirm(`Move "${account.name}" to the Trash? It waits there for 30 days.`)) AD.act(() => AD.call('removeAccount', { id: account.id }), 'Moved to the Trash.');
  }

  const renewalText = (a) => {
    if (!a.renews_on) return null;
    if (!a.renewal) return `Renewal date ${AD.longDate(a.renews_on)}`;
    return a.renewal.days < 0 ? `Was due ${AD.longDate(a.renews_on)} (${AD.days(a.renewal.days)})` : `Renews ${AD.longDate(a.renews_on)} (${AD.days(a.renewal.days)})`;
  };

  const item = (data, a) => h('li', null,
    h('div', { class: 'row' },
      h('span', null, h('strong', null, a.name),
        a.status === 'in-use' ? null : [' ', h('span', { class: 'chip' }, a.status_label)],
        a.priority ? h('span', { class: 'note' }, ` · ${a.priority_label} priority`) : null),
      h('span', { class: 'row start' },
        a.renewal?.soon && a.renewal.next ? h('button', { class: 'small', 'aria-label': `${a.name} has renewed`, onclick: () => renewed(a) }, 'Renewed') : null,
        h('button', { class: 'small', 'aria-label': `Edit ${a.name}`, onclick: () => edit(data, a) }, 'Edit'),
        h('button', { class: 'small', 'aria-label': `Remove ${a.name}`, onclick: () => remove(a) }, 'Remove'))),
    [
      [a.purpose, a.plan && `Plan: ${a.plan}`, a.store_name && `Store: ${a.store_name}`],
      [a.login_email && `Login: ${a.login_email}`, a.account_number && `Account number: ${a.account_number}`],
      [a.cost_shown && `${a.cost_shown}${every[a.period] ?? ''}`, renewalText(a)],
    ].map((parts) => parts.filter(Boolean).join(' · ')).filter(Boolean).map((line) => h('p', { class: 'note' }, line)),
    a.notes ? h('p', null, a.notes) : null);

  AD.routes.accounts = async () => {
    const data = await AD.call('accounts');
    const add = () => h('button', { class: 'primary', onclick: () => edit(data, null) }, 'Add an account');
    const out = [
      h('div', { class: 'row' }, h('h1', null, 'Accounts'), add()),
      h('p', { class: 'lead' }, 'Every service your publishing uses, what it costs and when it renews. Passwords do not go here: the locked vault for them is not built yet.'),
    ];
    if (!data.accounts.length) {
      out.push(AD.emptyCard('No accounts yet', 'Add the stores you sell through, the services you promote with and the ones that keep the business running. Renewals then show on your desk.', add()));
      return out;
    }
    const { totals, withoutCost } = data.yearly;
    out.push(h('section', { class: 'card accent', 'aria-labelledby': 'yearly' }, h('h2', { id: 'yearly' }, 'What it costs a year'),
      totals.length
        ? h('p', null, totals.map((t, i) => [i ? ' and ' : '', h('strong', { class: 'mono' }, t.shown)]))
        : h('p', null, 'No yearly or monthly cost is written down for an account in use.'),
      h('p', { class: 'note' }, 'The accounts in use, with monthly ones counted twelve times. One-off costs are left out, and currencies are not added together.',
        withoutCost ? ` ${AD.plural(withoutCost, 'account')} in use ${withoutCost === 1 ? 'has' : 'have'} no cost written down.` : '')));
    for (const [kind, name] of data.kinds) {
      const mine = data.accounts.filter((a) => a.kind === kind);
      if (!mine.length) continue;
      out.push(h('section', { class: 'card', 'aria-labelledby': `kind-${kind}` }, h('h2', { id: `kind-${kind}` }, name),
        h('ul', { class: 'list' }, mine.map((a) => item(data, a)))));
    }
    return out;
  };
})();
