'use strict';
// Promotion: campaigns, what they cost against what the books earned over the same dates, and how an audience grows.
(() => {
  const { h } = AD;
  const choices = (pairs) => pairs.map(([value, label]) => ({ value, label }));
  const MONTH_ONLY = /^\d{4}-\d{2}$/;
  const day = (text) => (MONTH_ONLY.test(text) ? monthName(text) : AD.longDate(text));
  const monthName = (text) => new Date(`${text}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const note = (...parts) => h('p', { class: 'note' }, parts.filter(Boolean).join(' · '));

  async function open(options) {
    if (await AD.form(options)) AD.refresh();
  }

  async function remove(call, args, what) {
    if (await AD.confirm(`Move ${what} to the Trash? It waits there for 30 days.`)) AD.act(() => AD.call(call, args), 'Moved to the Trash.');
  }

  // A cost typed with no currency touched goes with the one shown beside it.
  const send = (call, values, extra = {}) => (fields) => AD.call(call, { ...fields, ...extra, ...('amount' in fields && !('currency' in fields) && values.currency ? { currency: values.currency } : {}) });

  function editCampaign(data, campaign) {
    const values = campaign ? { ...campaign, amount: campaign.budget_typed, currency: campaign.currency ?? data.currency } : { starts_on: data.today, channel: 'ad', currency: data.currency };
    open({
      title: campaign ? 'Edit the campaign' : 'Add a campaign',
      values,
      fields: [
        { name: 'name', label: 'Name of the campaign', required: true },
        { name: 'channel', label: 'Kind', type: 'select', required: true, blank: '(choose)', options: choices(data.channels) },
        { name: 'book_id', label: 'For', type: 'select', blank: 'All your books', options: data.books.map((b) => ({ value: b.id, label: b.title })) },
        { name: 'starts_on', label: 'Starts', type: 'date', required: true },
        { name: 'ends_on', label: 'Ends', type: 'date', help: 'Leave empty while it has no end.' },
        { name: 'amount', label: 'Budget', placeholder: '100.00' },
        { name: 'currency', label: 'Currency', placeholder: 'USD' },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ],
      onSubmit: send('saveCampaign', values),
    });
  }

  function editSpend(data, campaign, spend) {
    const values = spend ? { ...spend, amount: spend.amount_typed } : { spent_on: data.today, currency: campaign.currency ?? data.currency };
    open({
      title: spend ? 'Edit the spending' : `${campaign.name}: add spending`,
      hint: 'It is counted in Profit, so don\'t type it there as well.',
      values,
      fields: [
        { name: 'amount', label: 'Amount', required: true, placeholder: '12.99' },
        { name: 'currency', label: 'Currency', required: true, placeholder: 'USD' },
        { name: 'spent_on', label: 'Date', type: 'date', required: true },
      ],
      onSubmit: send('saveSpend', values, spend ? {} : { campaign_id: campaign.id }),
    });
  }

  function editCount(data, count, measure) {
    const values = count ? { ...count } : { counted_on: data.today, measure };
    open({
      title: count ? 'Edit the count' : 'Add a count',
      values,
      fields: [
        { name: 'measure', label: 'What is counted', type: 'select', required: true, blank: '(choose)', options: data.measures.map((m) => ({ value: m, label: m })),
          create: { label: 'Something else…', noun: 'thing you count', make: async (name) => name } },
        { name: 'total', label: 'How many', type: 'number', required: true },
        { name: 'counted_on', label: 'Date', type: count && MONTH_ONLY.test(count.counted_on) ? 'text' : 'date', required: true },
      ],
      onSubmit: (fields) => AD.call('saveCount', fields),
    });
  }

  // ---- Bringing a file in: choose the columns, check what it would do, then bring it in. ----

  async function bringIn(data, campaign) {
    let file;
    try {
      const result = await window.desk.pickTableFile();
      if (!result.ok) throw new Error(result.message);
      file = result.value;
    } catch (problem) {
      AD.toast(problem.message);
      return;
    }
    if (!file) return;

    const fields = campaign ? data.spendFields : data.countFields;
    const part = campaign ? 'spend' : 'counts';
    let sheet = file.sheets[0];
    const select = (id, label, options, value, help) => h('div', { class: 'field' }, h('label', { for: id }, label),
      h('select', { id }, options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value ?? '') }, o.label))),
      help ? h('p', { class: 'help' }, help) : null);
    const input = (id, label, value, help, type = 'text') => h('div', { class: 'field' }, h('label', { for: id }, label),
      h('input', { id, type, value: value ?? '', autocomplete: 'off' }), help ? h('p', { class: 'help' }, help) : null);
    const columns = h('div');
    const drawColumns = () => columns.replaceChildren(...fields.map((f) => select(`in-${f.key}`, f.required ? `${f.label} (column)` : `${f.label} (column, if there is one)`,
      [{ value: '', label: '(none)' }, ...sheet.headings.map((name, i) => ({ value: i, label: name || `Column ${i + 1}` }))], sheet[part][f.key])));
    drawColumns();

    const result = h('p', { role: 'status', class: 'note' });
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    const save = h('button', { type: 'button', class: 'primary', disabled: true }, 'Bring them in');
    const check = h('button', { type: 'button' }, 'Check');
    const cancel = h('button', { type: 'button', 'data-dismiss': true }, 'Cancel');
    const body = h('div', { class: 'import-body' },
      h('p', { class: 'hint' }, `${file.fileName}. Say which column is which, then check it. Nothing is saved until you bring it in.`),
      file.sheets.length > 1 ? select('in-sheet', 'Sheet of the file', file.sheets.map((s) => ({ value: s.name, label: s.name })), sheet.name) : null,
      input('in-row', 'Row the headings are on', sheet.headerRow, null, 'number'),
      campaign ? null : select('in-measure', 'What is counted', data.measures.map((m) => ({ value: m, label: m })), data.measures[0]),
      campaign ? null : input('in-other', 'Or something else', '', 'Filled in, this is used instead of the list above.'),
      columns,
      select('in-order', 'Dates such as 03/04/2027 are', [{ value: 'month-first', label: 'Month first (4 March)' }, { value: 'day-first', label: 'Day first (3 April)' }], 'month-first'),
      select('in-decimal', 'Numbers are written', [{ value: '.', label: '1,234.56' }, { value: ',', label: '1.234,56' }], '.'),
      campaign ? input('in-fixed', 'Currency of the whole file', campaign.currency ?? data.currency, 'Used when no currency column is chosen.') : null,
      campaign ? input('in-only', 'Keep only rows for this campaign name', '', 'For a report that covers several campaigns. Leave empty to keep them all.') : null,
      error, result,
      h('div', { class: 'actions' }, cancel, check, save));
    const dialog = AD.dialog(campaign ? `${campaign.name}: bring in an ad report` : 'Bring in counts from a file', body, { wide: true, sticky: true });
    cancel.addEventListener('click', () => dialog.close());

    const at = (id) => body.querySelector(`#in-${id}`)?.value ?? '';
    // Choosing "March 4" for "4 March" gives another answer, so anything changed has to be checked again.
    const stale = () => { save.disabled = true; result.textContent = ''; error.hidden = true; };
    const fail = (problem) => { error.textContent = problem.message; error.hidden = false; save.disabled = true; result.textContent = ''; };
    const args = () => ({
      id: file.id, sheet: sheet.name,
      mapping: Object.fromEntries(fields.map((f) => [f.key, at(f.key)])),
      options: { headerRow: Number(at('row')) || null, dateOrder: at('order'), decimal: at('decimal'), currency: at('fixed') },
      ...(campaign ? { campaignId: campaign.id, only: at('only') } : { measure: at('other').trim() || at('measure') }),
    });
    body.addEventListener('change', async (event) => {
      stale();
      if (event.target.id !== 'in-sheet' && event.target.id !== 'in-row') return;
      try {
        if (event.target.id === 'in-sheet') sheet = file.sheets.find((s) => s.name === event.target.value);
        else sheet = await AD.call('promotionHeadings', { id: file.id, sheet: sheet.name, headerRow: Number(event.target.value) || null });
        body.querySelector('#in-row').value = sheet.headerRow ?? '';
        drawColumns();
      } catch (problem) { fail(problem); }
    });
    body.addEventListener('input', stale);

    const say = (answer) => {
      if (campaign) {
        const left = [
          answer.aside.outside && `${AD.plural(answer.aside.outside, 'row')} outside the campaign's dates`,
          answer.aside.other && `${AD.plural(answer.aside.other, 'row')} for other campaigns`,
          answer.aside.already && `${AD.plural(answer.aside.already, 'row')} already brought in`,
          answer.aside.undated && `${AD.plural(answer.aside.undated, 'row')} with no date, such as a total`,
        ].filter(Boolean);
        return `${AD.plural(answer.added, 'row')} to bring in${answer.total.length ? `, ${answer.total.join(' and ')} in all` : ''}.${left.length ? ` Left out: ${left.join('; ')}.` : ''}`;
      }
      return `${AD.plural(answer.added, 'new count')}, ${answer.changed} to change, ${answer.same} already there.`;
    };
    check.addEventListener('click', async () => {
      error.hidden = true;
      try {
        const answer = await AD.call(campaign ? 'readSpend' : 'readCounts', args());
        result.textContent = say(answer);
        save.disabled = campaign ? !answer.added : !(answer.added || answer.changed);
      } catch (problem) { fail(problem); }
    });
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        const answer = await AD.call(campaign ? 'bringInSpend' : 'bringInCounts', args());
        dialog.close();
        AD.toast(campaign ? `${AD.plural(answer.added, 'row')} brought in.` : `${AD.plural(answer.added + answer.changed, 'count')} brought in.`);
        AD.refresh();
      } catch (problem) { fail(problem); }
    });
  }

  // ---- Drawing. ----

  const rowActions = (what, edit, bin) => h('span', { class: 'row start' },
    edit ? h('button', { class: 'small', 'aria-label': `Edit ${what}`, onclick: edit }, 'Edit') : null,
    h('button', { class: 'small', 'aria-label': `Remove ${what}`, onclick: bin }, 'Remove'));

  const spending = (data, c) => (c.files.length + c.typed.length ? h('details', null,
    h('summary', null, 'What was spent, and when'),
    h('ul', { class: 'list' },
      c.files.map((f) => h('li', null, h('div', { class: 'row' },
        h('span', null, h('strong', { class: 'mono' }, f.amounts.join(' and ')), ` · ${f.name}`),
        rowActions(`the rows from ${f.name}`, null, () => remove('removeSpendFile', { campaign_id: c.id, file_name: f.name }, `the rows from ${f.name}`))),
      note(AD.plural(f.rows, 'row'), f.from === f.to ? day(f.from) : `${day(f.from)} to ${day(f.to)}`))),
      c.typed.map((s) => h('li', null, h('div', { class: 'row' },
        h('span', null, h('strong', { class: 'mono' }, s.amount_shown), ` · ${day(s.spent_on)}`),
        rowActions(`the spending of ${s.amount_shown}`, () => editSpend(data, c, s), () => remove('removeSpend', { id: s.id }, 'this spending'))))))) : null);

  const figure = (label, value) => [h('dt', null, label), h('dd', { class: 'mono' }, value)];

  function campaignCard(data, c) {
    const headingId = `campaign-${c.id}`;
    const months = c.months && (c.months[0] === c.months[1] ? `in ${monthName(c.months[0])}` : `from ${monthName(c.months[0])} to ${monthName(c.months[1])}`);
    return h('section', { class: 'card', 'aria-labelledby': headingId },
      h('div', { class: 'row' }, h('h2', { id: headingId }, c.name), h('span', { class: 'chip' }, c.state)),
      note(c.channel_label, c.for_label, c.ends_on ? `${AD.longDate(c.starts_on)} to ${AD.longDate(c.ends_on)}` : `From ${AD.longDate(c.starts_on)}`, c.budget_shown && `Budget ${c.budget_shown}`),
      h('dl', { class: 'facts' },
        figure('Spent', c.spent.length ? c.spent.join(' and ') : 'Nothing yet'),
        figure('Earned over the same dates', c.months ? (c.earned.length ? c.earned.join(' and ') : 'Nothing yet') : 'Not started'),
        c.clicks === null ? null : figure('Clicks', c.clicks.toLocaleString()),
        c.views === null ? null : figure('Views', c.views.toLocaleString())),
      c.over_budget ? h('p', { class: 'action' }, `Over budget by ${c.over_budget}.`) : null,
      months ? h('p', { class: 'note' }, `Royalty reports go by month, so the earnings are everything ${c.book_id ? 'that book' : 'your books'} made ${months}, from every cause and not only this campaign. Direct sales count by the day.`) : null,
      c.notes ? h('p', null, c.notes) : null,
      spending(data, c),
      h('p', { class: 'row start' },
        h('button', { class: 'small', onclick: () => editSpend(data, c, null) }, 'Add spending'),
        h('button', { class: 'small', onclick: () => bringIn(data, c) }, 'Bring in an ad report'),
        h('button', { class: 'small', 'aria-label': `Edit ${c.name}`, onclick: () => editCampaign(data, c) }, 'Edit'),
        h('button', { class: 'small', 'aria-label': `Remove ${c.name}`, onclick: () => remove('removeCampaign', { id: c.id }, `"${c.name}" and what was spent on it`) }, 'Remove')));
  }

  // A line of the counts over time. The numbers themselves are in the list under it.
  function line(m) {
    if (m.counts.length < 2) return null;
    const NS = 'http://www.w3.org/2000/svg';
    const values = m.counts.map((c) => c.total);
    const low = Math.min(...values);
    const span = Math.max(...values) - low || 1;
    const svg = document.createElementNS(NS, 'svg');
    for (const [key, value] of Object.entries({ viewBox: '0 0 300 60', class: 'trend', role: 'img', preserveAspectRatio: 'none',
      'aria-label': `${m.measure} over time, from ${values[0]} to ${values.at(-1)}` })) svg.setAttribute(key, value);
    const path = document.createElementNS(NS, 'polyline');
    path.setAttribute('points', values.map((v, i) => `${(i * 300) / (values.length - 1)},${56 - ((v - low) * 52) / span}`).join(' '));
    svg.append(path);
    return svg;
  }

  function measureBlock(data, m) {
    const change = m.change === null ? null : m.change === 0 ? `No change since ${day(m.since)}` : `${m.change > 0 ? 'Up' : 'Down'} ${Math.abs(m.change).toLocaleString()} since ${day(m.since)}`;
    return h('div', null,
      h('div', { class: 'row' }, h('h3', null, m.measure), h('button', { class: 'small', 'aria-label': `Add a count of ${m.measure}`, onclick: () => editCount(data, null, m.measure) }, 'Add a count')),
      h('p', null, h('strong', { class: 'mono' }, m.latest.total.toLocaleString()), ` on ${day(m.latest.counted_on)}`),
      change ? h('p', { class: 'note' }, change) : null,
      line(m),
      h('details', null, h('summary', null, `Every count of ${m.measure}`),
        h('ul', { class: 'list' }, [...m.counts].reverse().map((c) => h('li', null, h('div', { class: 'row' },
          h('span', null, h('strong', { class: 'mono' }, c.total.toLocaleString()), ` · ${day(c.counted_on)}`),
          rowActions(`the count of ${day(c.counted_on)}`, () => editCount(data, c), () => remove('removeCount', { id: c.id }, 'this count'))))))));
  }

  AD.routes.promotion = async () => {
    const data = await AD.call('promotion');
    const out = [
      h('div', { class: 'row' }, h('h1', null, 'Promotion'), h('span', { class: 'row start' },
        h('button', { class: 'primary', onclick: () => editCampaign(data, null) }, 'Add a campaign'),
        h('button', { onclick: () => editCount(data, null) }, 'Add a count'))),
      h('p', { class: 'lead' }, 'Your ads and promotions beside what your books earned over the same dates, and how your audience grows. What you spend here is counted in Profit.'),
    ];
    if (data.campaigns.length) out.push(...data.campaigns.map((c) => campaignCard(data, c)));
    else out.push(AD.emptyCard('No campaigns yet', 'Add an ad, a promotion or a price deal with its dates, then what it cost.', h('button', { class: 'primary', onclick: () => editCampaign(data, null) }, 'Add a campaign')));
    out.push(h('section', { class: 'card accent', 'aria-labelledby': 'audience' },
      h('div', { class: 'row' }, h('h2', { id: 'audience' }, 'Audience'), h('button', { class: 'small', onclick: () => bringIn(data, null) }, 'Bring in from a file')),
      data.audience.length
        ? data.audience.map((m) => measureBlock(data, m))
        : h('p', { class: 'note' }, 'Your mailing list, followers or downloads over time. Add a count, or bring them in from a file.')));
    return out;
  };
})();
