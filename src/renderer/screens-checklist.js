'use strict';
// The business checklist: each job of setting up and running the business, when it is due, what it costs and what it waits for.
(() => {
  const { h } = AD;
  const choices = (pairs) => pairs.map(([value, label]) => ({ value, label }));

  async function edit(data, job) {
    const values = job
      ? { ...job, currency: job.currency ?? data.currency }
      : { phase: 'other', status: 'to-do', currency: data.currency, waits_on: [] };
    // Jobs still open can be waited for, and so can one already chosen.
    const others = data.jobs.filter((other) => other.id !== job?.id && (!other.closed || values.waits_on.includes(other.id)));
    const saved = await AD.form({
      title: job ? 'Edit the job' : 'Add a job',
      hint: 'Only the job and its part of the list are needed.',
      values,
      fields: [
        { name: 'title', label: 'The job', required: true },
        { name: 'phase', label: 'Part of the list', type: 'select', required: true, blank: '(choose)', options: choices(data.phases) },
        { name: 'status', label: 'Status', type: 'select', required: true, blank: '(choose)', options: choices(data.statuses) },
        { name: 'due_on', label: 'Due', type: 'date' },
        { name: 'amount', label: 'Cost', placeholder: '12.99', help: 'Leave it empty if it costs nothing or you do not know.' },
        { name: 'currency', label: 'Currency', placeholder: 'USD' },
        ...(others.length ? [{ name: 'waits_on', label: 'Waits for', type: 'checks', options: AD.options(others, (other) => other.title), help: 'Tick the jobs that have to come first.' }] : []),
        { name: 'notes', label: 'Notes', type: 'textarea', help: 'Not for passwords or security answers.' },
      ],
      onSubmit: (fields) => AD.call('saveJob', 'amount' in fields && !('currency' in fields) && values.currency ? { ...fields, currency: values.currency } : fields),
    });
    if (saved) AD.refresh();
  }

  async function remove(job) {
    if (await AD.confirm(`Move "${job.title}" to the Trash? It waits there for 30 days.`)) AD.act(() => AD.call('removeJob', { id: job.id }), 'Moved to the Trash.');
  }

  const dueText = (job) => {
    if (job.status === 'done') return job.done_on ? `Done ${AD.longDate(job.done_on)}` : null;
    if (!job.due_on) return null;
    if (!job.due) return `Was due ${AD.longDate(job.due_on)}`;
    return job.due.days < 0 ? `Was due ${AD.longDate(job.due_on)} (${AD.days(job.due.days)})` : `Due ${AD.longDate(job.due_on)} (${AD.days(job.due.days)})`;
  };

  const item = (data, job) => h('li', null,
    h('div', { class: 'row' },
      h('span', null, h('strong', null, job.title), job.status === 'to-do' ? null : [' ', h('span', { class: 'chip' }, job.status_label)]),
      h('span', { class: 'row start' },
        job.closed
          ? h('button', { class: 'small', 'aria-label': `${job.title}: not done after all`, onclick: () => AD.act(() => AD.call('saveJob', { id: job.id, status: 'to-do' })) }, 'Reopen')
          : h('button', { class: 'small', 'aria-label': `${job.title}: done`, onclick: () => AD.act(() => AD.call('saveJob', { id: job.id, status: 'done' })) }, 'Done'),
        h('button', { class: 'small', 'aria-label': `Edit ${job.title}`, onclick: () => edit(data, job) }, 'Edit'),
        h('button', { class: 'small', 'aria-label': `Remove ${job.title}`, onclick: () => remove(job) }, 'Remove'))),
    job.waiting_for.length ? h('p', { class: 'note' }, `Waiting for: ${job.waiting_for.join('; ')}`) : null,
    [dueText(job), job.cost_shown].filter(Boolean).length ? h('p', { class: 'note' }, [dueText(job), job.cost_shown].filter(Boolean).join(' · ')) : null,
    job.notes ? h('p', null, job.notes) : null);

  AD.routes.checklist = async () => {
    const data = await AD.call('checklist');
    const add = () => h('button', { class: 'primary', onclick: () => edit(data, null) }, 'Add a job');
    const starter = () => h('button', { onclick: () => AD.act(() => AD.call('addStarterJobs'), 'The starter list is added.') }, 'Add the starter list');
    const out = [
      h('div', { class: 'row' }, h('h1', null, 'Checklist'), h('span', { class: 'row start' }, data.jobs.length && data.starterMissing ? starter() : null, add())),
      h('p', { class: 'lead' }, 'The jobs of setting up and running your publishing business: when each is due, what it costs and what it is waiting for.'),
    ];
    if (!data.jobs.length) {
      out.push(AD.emptyCard('Nothing on your checklist yet', 'Start from the list of jobs most authors meet, then change it to suit you. It is a reminder, not legal or tax advice.', h('p', { class: 'row start' }, starter(), add())));
      return out;
    }
    const counted = data.jobs.filter((job) => job.status !== 'not-needed');
    const done = counted.filter((job) => job.status === 'done').length;
    const { ahead, paid } = data.totals;
    const sums = (list) => list.map((shown, i) => [i ? ' and ' : '', h('strong', { class: 'mono' }, shown)]);
    out.push(h('section', { class: 'card accent', 'aria-labelledby': 'progress' }, h('h2', { id: 'progress' }, `${done} of ${AD.plural(counted.length, 'job')} done`),
      ahead.length ? h('p', null, 'Still to pay: ', sums(ahead)) : null,
      paid.length ? h('p', null, 'Paid: ', sums(paid)) : null));
    for (const [phase, name] of data.phases) {
      const mine = data.jobs.filter((job) => job.phase === phase);
      if (!mine.length) continue;
      out.push(h('section', { class: 'card', 'aria-labelledby': `phase-${phase}` }, h('h2', { id: `phase-${phase}` }, name),
        h('ul', { class: 'list' }, mine.map((job) => item(data, job)))));
    }
    return out;
  };
})();
