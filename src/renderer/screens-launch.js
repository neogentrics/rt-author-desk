'use strict';
// Launch plans, and the listing kit of one book.
(() => {
  const { h } = AD;
  const choices = (pairs) => pairs.map(([value, label]) => ({ value, label }));

  async function open(options) {
    if (await AD.form(options)) AD.refresh();
  }

  function editLaunch(data, launch) {
    open({
      title: launch ? `The launch of "${launch.title}"` : 'Plan a launch',
      hint: launch ? 'Every task moves with the release date.' : 'The plan starts from your template, or a starter plan. Change it to suit.',
      values: launch ?? {},
      fields: [
        ...(launch ? [] : [{ name: 'book_id', label: 'Book', type: 'select', required: true, blank: '(choose)', options: data.books.map((b) => ({ value: b.id, label: b.title })) }]),
        { name: 'release_on', label: 'Release date', type: 'date', required: true },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ],
      onSubmit: (fields) => AD.call('saveLaunch', fields),
    });
  }

  function editTask(data, launch, task) {
    open({
      title: task ? 'Edit the task' : 'Add a task',
      values: task ?? { kind: 'other', due_on: launch.release_on },
      fields: [
        { name: 'title', label: 'The task', required: true },
        { name: 'kind', label: 'Kind', type: 'select', required: true, blank: '(choose)', options: choices(data.kinds) },
        { name: 'due_on', label: 'Due', type: 'date', required: true, help: 'Kept as days before the release, so it moves when the release does.' },
      ],
      onSubmit: (fields) => AD.call('saveLaunchTask', task ? fields : { ...fields, launch_id: launch.id }),
    });
  }

  function editRules(rules) {
    open({
      title: 'Release spacing',
      hint: 'A launch that breaks one of these shows a warning. Leave a box empty for no rule.',
      values: rules,
      fields: [
        { name: 'series_gap_days', label: 'Days between books of one series', type: 'number' },
        { name: 'any_gap_days', label: 'Days between any two of your books', type: 'number' },
      ],
      onSubmit: (fields) => AD.call('saveLaunchRules', fields),
    });
  }

  async function remove(call, id, what) {
    if (await AD.confirm(`Move ${what} to the Trash? It waits there for 30 days.`)) AD.act(() => AD.call(call, { id }), 'Moved to the Trash.');
  }

  const when = (date, days) => `${AD.longDate(date)} (${AD.days(days)})`;

  const task = (data, launch, t) => h('li', null,
    h('div', { class: 'row' },
      h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: t.done, 'aria-label': `Done: ${t.title}`, onchange: (e) => AD.act(() => AD.call('saveLaunchTask', { id: t.id, done: e.target.checked })) }),
        ' ', t.title),
      h('span', { class: 'row start' },
        h('button', { class: 'small', 'aria-label': `Edit ${t.title}`, onclick: () => editTask(data, launch, t) }, 'Edit'),
        h('button', { class: 'small', 'aria-label': `Remove ${t.title}`, onclick: () => remove('removeLaunchTask', t.id, `"${t.title}"`) }, 'Remove'))),
    h('p', { class: 'note' }, `${t.kind_label} · ${t.done ? `Done ${AD.longDate(t.done_on)}` : `${t.days < 0 ? 'Was due' : 'Due'} ${when(t.due_on, t.days)}`}`));

  const launchCard = (data, launch) => h('section', { class: 'card', 'aria-label': launch.title },
    h('div', { class: 'row' }, h('h2', null, launch.title),
      h('span', { class: 'row start' },
        h('a', { class: 'button small', href: `#/kit/${encodeURIComponent(launch.book_id)}` }, 'Listing kit'),
        h('button', { class: 'small', 'aria-label': `Move or edit the launch of ${launch.title}`, onclick: () => editLaunch(data, launch) }, 'Change date'),
        h('button', { class: 'small', 'aria-label': `Remove the launch of ${launch.title}`, onclick: () => remove('removeLaunch', launch.id, `the plan for "${launch.title}"`) }, 'Remove'))),
    h('p', null, `${launch.days < 0 ? 'Released' : 'Release'} ${when(launch.release_on, launch.days)} · ${launch.left ? AD.plural(launch.left, 'task') + ' left' : 'every task done'}`),
    launch.warnings.map((w) => h('p', { class: 'action' }, h('strong', null, 'Spacing: '), w)),
    launch.notes ? h('p', null, launch.notes) : null,
    h('ul', { class: 'list' }, launch.tasks.map((t) => task(data, launch, t))),
    h('p', { class: 'row start' },
      h('button', { class: 'small', onclick: () => editTask(data, launch, null) }, 'Add a task'),
      h('button', { class: 'small', onclick: () => AD.act(() => AD.call('keepLaunchTemplate', { id: launch.id }), 'New launches will start from this plan.') }, 'Use as my template')));

  AD.routes.launch = async () => {
    const data = await AD.call('launches');
    const add = () => (data.books.length
      ? h('button', { class: 'primary', onclick: () => editLaunch(data, null) }, 'Plan a launch')
      : h('button', { class: 'primary', onclick: AD.addBook }, 'Add a book first'));
    const out = [
      h('div', { class: 'row' }, h('h1', null, 'Launch'), h('span', { class: 'row start' }, add(), h('button', { onclick: () => editRules(data.rules) }, 'Release spacing'))),
      h('p', { class: 'lead' }, 'Dated tasks worked back from each release date. Move the date and they move with it.'),
    ];
    if (!data.launches.length) {
      out.push(AD.emptyCard('No launch planned', 'Choose a book and its release date to get a plan of what to do and when.', add()));
    } else {
      out.push(...data.launches.map((launch) => launchCard(data, launch)));
    }
    if (data.books.length) {
      out.push(h('section', { class: 'card', 'aria-labelledby': 'kits' }, h('h2', { id: 'kits' }, 'Listing kits'),
        h('ul', { class: 'list' }, data.books.map((b) => h('li', null, h('a', { href: `#/kit/${encodeURIComponent(b.id)}` }, b.title))))));
    }
    return out;
  };

  // ---- The listing kit of one book. ----

  const FIELDS = [['description', 'Description'], ['keywords', 'Keywords'], ['categories', 'Categories']];
  const LIMITS = [['description_chars', 'Characters in the description'], ['keywords_count', 'Number of keywords'], ['keyword_chars', 'Characters in one keyword'],
    ['keywords_chars', 'Characters in all keywords together'], ['categories_count', 'Number of categories']];

  function editText(view, store) {
    open({
      title: store ? `${store.name}: its own version` : 'The text for every store',
      hint: store ? 'Fill in only what this store needs differently. An empty box follows the book.' : 'Keywords and categories go one to a line.',
      values: store ? store.own : view.own,
      fields: FIELDS.map(([name, label]) => ({ name, label, type: 'textarea' })),
      onSubmit: (fields) => AD.call('saveListingText', { ...fields, book_id: view.book_id, ...(store ? { store_id: store.id } : {}) }),
    });
  }

  function editLimits(store) {
    open({
      title: `${store.name}: its limits`,
      hint: 'Check them against the store\'s own help: stores change them. Leave a box empty for no limit.',
      values: store.limits,
      fields: LIMITS.map(([name, label]) => ({ name, label, type: 'number' })),
      onSubmit: (fields) => AD.call('saveStoreLimits', { ...fields, store_id: store.id }),
    });
  }

  const copy = (store, key, label) => h('div', null,
    h('div', { class: 'row' }, h('h3', null, label), store.text[key]
      ? h('button', { class: 'small', 'aria-label': `Copy the ${label.toLowerCase()} for ${store.name}`, onclick: async () => {
        const answer = await window.desk.copyText(store.text[key]);
        AD.toast(answer.ok ? `${label} copied.` : answer.message);
      } }, 'Copy')
      : null),
    store.text[key] ? h('p', { class: 'listing-text' }, store.text[key]) : h('p', { class: 'note' }, 'Nothing written yet.'));

  const checklist = (store) => h('div', null,
    h('h3', null, 'Before it goes live'),
    store.checks.length ? h('ul', { class: 'list' }, store.checks.map((c) => h('li', null,
      h('div', { class: 'row' }, h('span', null, c.title),
        h('span', { class: 'row start' },
          c.ticked.map((t) => h('label', { class: 'check' },
            h('input', { type: 'checkbox', checked: t.done, 'aria-label': `${c.title}, ${t.format}`, onchange: (e) => AD.act(() => AD.call('tickListing', { check_id: c.id, edition_id: t.edition_id, done: e.target.checked })) }),
            ' ', t.format)),
          h('button', { class: 'small', 'aria-label': `Remove ${c.title}`, onclick: () => remove('removeListingCheck', c.id, `"${c.title}"`) }, 'Remove'))))))
      : null,
    h('p', { class: 'row start' },
      store.checks.length ? null : h('button', { class: 'small', onclick: () => AD.act(() => AD.call('addStarterChecks', { store_id: store.id }), 'The starter checklist is added.') }, 'Add a starter checklist'),
      h('button', { class: 'small', onclick: () => open({ title: `${store.name}: add to the checklist`, fields: [{ name: 'title', label: 'To check', required: true }], onSubmit: (fields) => AD.call('addListingCheck', { ...fields, store_id: store.id }) }) }, 'Add an item')));

  const storeCard = (view, store) => h('details', { class: 'card', open: store.listed },
    h('summary', null, h('strong', null, store.name), store.problems.length ? [' ', h('span', { class: 'chip' }, AD.plural(store.problems.length, 'problem'))] : null),
    store.problems.map((p) => h('p', { class: 'action' }, p)),
    FIELDS.map(([key, label]) => copy(store, key, label)),
    checklist(store),
    h('p', { class: 'row start' },
      h('button', { class: 'small', onclick: () => editText(view, store) }, 'Change for this store'),
      h('button', { class: 'small', onclick: () => editLimits(store) }, 'Limits')));

  AD.routes.kit = async (id) => {
    const view = await AD.call('listingKit', { book_id: decodeURIComponent(id ?? '') });
    return [
      h('div', { class: 'row' }, h('h1', null, `Listing kit: ${view.title}`), h('button', { class: 'primary', onclick: () => editText(view, null) }, 'Write the text')),
      h('p', { class: 'lead' }, 'Write it once, then copy each field into the store. The app never signs in to a store.'),
      h('p', null, h('a', { href: `#/book/${encodeURIComponent(view.book_id)}` }, 'Back to the book')),
      ...view.stores.map((store) => storeCard(view, store)),
    ];
  };
})();
