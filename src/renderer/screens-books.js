'use strict';
// Books, and the page for one book: its store grid, its editions, and the forms that change them.
(() => {
  const { h } = AD;
  const cap = (text) => text[0].toUpperCase() + text.slice(1);
  const STATUSES = ['planned', 'in progress', 'live', 'pulled', 'being reworked'];
  const PROGRESS = ['not started', 'draft', 'final'];
  const choices = (values) => values.map((v) => ({ value: v, label: cap(v) }));
  const bookLink = (id) => `#/book/${encodeURIComponent(id)}`;

  // What the list is narrowed to. A saved view sets it; changing a box is then this visit's own.
  // The filter stays as it was left, from one start of the app to the next.
  let filter = (() => {
    try { return JSON.parse(localStorage.getItem('rtad.filter')) ?? {}; } catch { return {}; }
  })();
  let shownView = null;
  const keepFilter = () => { if (!AD.state.sample) localStorage.setItem('rtad.filter', JSON.stringify(filter)); };
  const { NEEDS, cleanFilter, filterBooks } = window.ADArrange;

  function bookTable(books) {
    const shown = filterBooks(books, filter);
    const narrowed = Object.keys(cleanFilter(filter)).length > 0;
    if (!shown.length) return [h('p', { role: 'status' }, 'No book matches. Change the choices above, or show every book.')];
    return [h('div', { class: 'tablewrap' }, h('table', null,
      h('caption', { class: 'note' }, narrowed ? `${shown.length} of ${AD.plural(books.length, 'book')}.` : 'Your books, with their series together.'),
      h('thead', null, h('tr', null, ['Title', 'Series', 'Pen name', 'Formats', 'Where it is', 'Clashes'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, shown.map((b) => {
        const row = h('tr', null,
          h('td', null, h('a', { href: bookLink(b.id) }, b.title), b.subtitle ? h('span', { class: 'note' }, ` — ${b.subtitle}`) : null),
          h('td', null, b.series_name ? `${b.series_name}${b.series_number ? ` #${b.series_number}` : ''}` : ''),
          h('td', null, b.pen_name ?? ''),
          h('td', null, b.formats.join(', ')),
          h('td', null, h('span', { class: `chip ${b.business_status === 'live' ? 'live' : ''}` }, cap(b.business_status))),
          h('td', null, b.clash_count ? h('span', { class: 'chip problem' }, b.clash_count) : ''));
        row.menuExtras = [['Listing kit', () => { location.hash = `#/kit/${encodeURIComponent(b.id)}`; }]];
        return row;
      }))))];
  }

  function viewBar(books, views) {
    const results = h('div', null, bookTable(books));
    const redraw = () => { keepFilter(); results.replaceChildren(...bookTable(books)); };
    const pick = (key, label, options) => h('div', { class: 'field' }, h('label', { for: `filter-${key}` }, label),
      h('select', { id: `filter-${key}`, onchange: (e) => { filter[key] = e.target.value; redraw(); } },
        h('option', { value: '' }, 'Any'), options.map(([value, text]) => h('option', { value, selected: filter[key] === value }, text))));
    const unique = (id, name) => [...new Map(books.filter((b) => b[id]).map((b) => [b[id], b[name]]))].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    const current = views.find((v) => v.id === shownView);
    const open = Object.keys(cleanFilter(filter)).length > 0;
    return [
      views.length ? h('p', { class: 'row start', 'aria-label': 'Saved views', role: 'group' },
        h('a', { class: 'button small', href: '#/books', onclick: () => { filter = {}; shownView = null; AD.refresh(); } }, 'Every book'),
        views.map((v) => h('a', { class: 'button small', href: `#/books/${encodeURIComponent(v.id)}`, 'aria-current': v.id === shownView ? 'true' : null }, v.name))) : null,
      h('p', null, h('button', { type: 'button', class: 'small', 'aria-expanded': String(open), 'aria-controls': 'filters', onclick: (e) => {
        const panel = document.getElementById('filters');
        panel.hidden = !panel.hidden;
        e.target.setAttribute('aria-expanded', String(!panel.hidden));
      } }, 'Show only some books')),
      h('section', { class: 'card', id: 'filters', 'aria-label': 'Show only some books', hidden: !open },
        h('div', { class: 'filters' },
          h('div', { class: 'field' }, h('label', { for: 'filter-text' }, 'Words in the title, series or pen name'),
            h('input', { id: 'filter-text', type: 'search', value: filter.text ?? '', autocomplete: 'off', oninput: (e) => { filter.text = e.target.value; redraw(); } })),
          pick('status', 'Where it is', STATUSES.map((s) => [s, cap(s)])),
          pick('format', 'Has a format', [...new Set(books.flatMap((b) => b.formats))].sort().map((f) => [f, cap(f)])),
          pick('series_id', 'Series', unique('series_id', 'series_name')),
          pick('pen_name_id', 'Pen name', unique('pen_name_id', 'pen_name')),
          pick('needs', 'Still needs', NEEDS)),
        h('p', { class: 'row start' },
          h('button', { type: 'button', class: 'small', onclick: async () => {
            const saved = await AD.form({
              title: 'Save this view', values: { name: current?.name ?? '' }, fields: [{ name: 'name', label: 'Name of the view', required: true }],
              hint: 'It gets a button here and on the Desk. Saving under the same name replaces it.',
              onSubmit: async (fields) => { shownView = (await AD.call('saveView', { name: fields.name ?? current?.name, filter })).id; },
            });
            if (saved) location.hash = `#/books/${encodeURIComponent(shownView)}`;
            if (saved) AD.refresh();
          } }, 'Save this view'),
          current ? h('button', { type: 'button', class: 'small', onclick: async () => {
            if (!(await AD.confirm(`Remove the view "${current.name}"? Your books are not touched.`))) return;
            await AD.call('removeView', { id: current.id });
            filter = {};
            shownView = null;
            location.hash = '#/books';
            AD.refresh();
          } }, 'Remove this view') : null)),
      results,
    ];
  }

  AD.routes.books = async (id) => {
    const [books, views] = await Promise.all([AD.call('books'), AD.call('savedViews')]);
    const view = views.find((v) => v.id === id);
    // Coming to a view sets the boxes to it; coming back to the whole list from a view clears them.
    if (view && shownView !== view.id) { filter = { ...view.filter }; shownView = view.id; }
    else if (!view && shownView) { filter = {}; shownView = null; }
    keepFilter();
    const out = [h('div', { class: 'row' }, h('h1', null, 'Books'),
      h('span', { class: 'row start' }, h('button', { onclick: AD.importBooks }, 'Bring in books from a file…'), h('button', { class: 'primary', onclick: AD.addBook }, 'Add a book')))];
    if (!books.length) {
      out.push(AD.emptyCard('No books yet', 'Add a book to start your catalog. A title is enough, and the rest can come later. If you keep a list of your books in a spreadsheet, or in Notion, you can bring it in as a CSV file.',
        h('button', { class: 'primary', onclick: AD.addBook }, 'Add a book'), h('button', { onclick: AD.importBooks }, 'Bring in books from a file…'), AD.tourButton()));
      out.push(await AD.importsCard());
      return out.filter(Boolean);
    }
    out.push(...viewBar(books, views));
    out.push(await AD.importsCard());
    return out;
  };

  // ---- Forms -------------------------------------------------------------------------------------------------------

  async function editBook(page) {
    const names = await AD.call('names');
    const { book } = page;
    await AD.form({
      title: 'Edit the book',
      values: book,
      fields: [
        { name: 'title', label: 'Title', required: true },
        { name: 'subtitle', label: 'Subtitle' },
        { name: 'description', label: 'Description', type: 'textarea', help: 'The text a store shows. It goes in the upload folder.' },
        { name: 'keywords', label: 'Keywords', help: 'With commas between.' },
        { name: 'series_id', label: 'Series', type: 'select', options: AD.options(names.series, (s) => s.name), blank: '(not in a series)', create: AD.creatable.series },
        { name: 'series_number', label: 'Number in the series' },
        { name: 'pen_name_id', label: 'Pen name', type: 'select', options: AD.options(names.penNames, (p) => p.name), blank: '(none)', create: AD.creatable.penName },
        { name: 'business_status', label: 'Where it is', type: 'select', options: choices(STATUSES), blank: '(choose)' },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ],
      onSubmit: (fields) => AD.call('saveBook', fields),
    });
    AD.refresh();
  }

  async function removeBook(page) {
    if (!(await AD.confirm(`Remove "${page.book.title}"? It has no editions, so nothing else goes with it. It waits in the Trash for 30 days, and you can bring it back.`, 'Move to the Trash'))) return;
    try {
      await AD.call('removeBook', { id: page.book.id });
      AD.toast('Moved to the Trash. You can bring it back for 30 days.');
      location.hash = '#/books';
    } catch (problem) {
      AD.toast(problem.message);
    }
  }

  async function editionForm(page, edition) {
    const names = await AD.call('names');
    const saved = await AD.form({
      title: edition ? 'Edit the edition' : 'Add an edition',
      values: edition ?? { cover_status: 'not started', files_status: 'not started' },
      fields: [
        { name: 'format', label: 'Format', type: 'select', required: true, blank: '(choose)', options: choices(['ebook', 'paperback', 'hardcover', 'large print', 'audiobook']) },
        { name: 'label', label: 'Name for this edition', help: 'Only needed to tell two of one format apart, such as "second edition".' },
        { name: 'release_date', label: 'Release date', type: 'date' },
        { name: 'page_count', label: 'Pages', type: 'number', help: 'Print and ebook.' },
        { name: 'length_minutes', label: 'Length in minutes', type: 'number', help: 'Audiobook only.' },
        { name: 'trim_size', label: 'Trim size', placeholder: '5.5 x 8.5 in' },
        { name: 'paper', label: 'Paper' },
        { name: 'cover_status', label: 'Cover', type: 'select', options: choices(PROGRESS), blank: '(choose)' },
        { name: 'files_status', label: 'Final files', type: 'select', options: choices(PROGRESS), blank: '(choose)' },
        { name: 'publisher_name_id', label: 'Publisher name', type: 'select', options: AD.options(names.publishers, (p) => p.name), blank: '(none)', create: AD.creatable.publisher },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ],
      onSubmit: (fields) => AD.call('saveEdition', edition ? fields : { ...fields, book_id: page.book.id }),
    });
    if (saved) AD.refresh();
  }

  async function removeEdition(page, edition) {
    const listings = edition.listings.length;
    const recordings = edition.recordings.length;
    const credits = edition.credits.length;
    const goes = [listings && `its ${AD.plural(listings, 'listing')} and prices`, recordings && `its ${AD.plural(recordings, 'recording')}`, credits && `its ${AD.plural(credits, 'credit')}`].filter(Boolean);
    const message = `Remove this ${edition.format}?${goes.length ? ` ${goes.join(' and ')[0].toUpperCase()}${goes.join(' and ').slice(1)} go with it.` : ''}${edition.isbns.length ? ' Its ISBNs go back in your register.' : ''} It waits in the Trash for 30 days, and you can bring it all back.`;
    if (!(await AD.confirm(message, 'Move to the Trash'))) return;
    await AD.act(() => AD.call('removeEdition', { id: edition.id }), 'Moved to the Trash. You can bring it back for 30 days.');
  }

  async function isbnForm(edition) {
    const names = await AD.call('names');
    const saved = await AD.form({
      title: 'Add an ISBN',
      hint: 'Write it any way you like, with or without hyphens. An ISBN-10 is kept as its ISBN-13.',
      values: { issuer: 'bought' },
      fields: [
        { name: 'number', label: 'ISBN', required: true },
        { name: 'issuer', label: 'Who issued it', type: 'select', options: [
          { value: 'bought', label: 'You bought it' }, { value: 'store', label: "A store's free ISBN" }, { value: 'given', label: 'Given to you' }], blank: '(choose)' },
        { name: 'store_id', label: 'Which store gave it', type: 'select', options: AD.options(names.stores, (s) => s.name), blank: '(not from a store)',
          help: 'Needed for a store\'s free ISBN, which can only be used on that store.' },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ],
      onSubmit: ({ number, issuer, store_id: storeId, notes }) => AD.call('addIsbn', { number, issuer, storeId, notes, editionId: edition.id }),
    });
    if (saved) AD.refresh();
  }

  async function recordingForm(edition, recording) {
    const names = await AD.call('names');
    const others = edition.recordings.filter((r) => !recording || r.id !== recording.id);
    const saved = await AD.form({
      title: recording ? 'Edit the recording' : 'Add a recording',
      hint: 'One audio version of this book. A store\'s own auto-made voice is a recording too.',
      values: recording ?? { voice: 'human', replacing: 'keep' },
      fields: [
        { name: 'voice', label: 'Voice', type: 'select', required: true, blank: '(choose)', options: [
          { value: 'human', label: 'Human' }, { value: 'synthesized', label: 'Synthesized' }, { value: 'cloned', label: 'Cloned voice (counts as synthesized)' }] },
        { name: 'read_by', label: 'Read by', help: 'The narrator, or the voice and tool that made it.' },
        { name: 'permission_note', label: 'Permission for a cloned voice', type: 'textarea', help: 'Whose voice it is, and the permission you have.' },
        { name: 'rights_holder', label: 'Who holds the rights' },
        { name: 'exclusive', label: 'Tied to an exclusive deal', type: 'checkbox' },
        { name: 'exclusive_store_id', label: 'Exclusive to which store', type: 'select', options: AD.options(names.stores, (s) => s.name), blank: '(none)' },
        { name: 'exclusive_until', label: 'Exclusive until', type: 'date' },
        { name: 'royalty_share', label: 'A Royalty Share contract', type: 'checkbox' },
        { name: 'contract_note', label: 'Contract notes', type: 'textarea' },
        { name: 'replacing', label: 'Replacing', type: 'select', options: [{ value: 'keep', label: 'Keep it' }, { value: 'waiting', label: 'Waiting to be replaced' }], blank: '(choose)' },
        { name: 'replaced_by_id', label: 'Replaced by', type: 'select', options: AD.options(others, (r) => r.read_by || r.voice), blank: '(not yet)' },
        { name: 'replaced_on', label: 'Swapped on', type: 'date' },
        { name: 'length_minutes', label: 'Length in minutes', type: 'number' },
        { name: 'finished_on', label: 'Finished on', type: 'date' },
        { name: 'studio_project', label: 'RT Audio Studio project' },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ],
      onSubmit: (fields) => AD.call('saveRecording', recording ? fields : { ...fields, edition_id: edition.id }),
    });
    if (saved) AD.refresh();
  }

  // Who is credited on an edition, one person in one role at a time.
  async function creditForm(edition, credit) {
    const names = await AD.call('names');
    const saved = await AD.form({
      title: credit ? 'Edit the credit' : 'Credit someone on this edition',
      hint: credit ? null : 'An editor, a cover artist, a narrator and so on. The same person can be credited in two roles, one at a time.',
      values: credit ?? {},
      fields: [
        { name: 'person_id', label: 'Who', type: 'select', required: true, blank: '(choose)', options: AD.options(names.people, (p) => p.name), create: AD.creatable.person },
        { name: 'role', label: 'What they did', type: 'select', required: true, blank: '(choose)', options: names.roles },
        { name: 'notes', label: 'Notes', type: 'textarea', help: 'For "Other", say what it was.' },
      ],
      onSubmit: (fields) => AD.call('saveCredit', credit ? fields : { ...fields, edition_id: edition.id }),
    });
    if (saved) AD.refresh();
  }

  // Which of an edition's credits a store shows. Nothing is ticked until you say so, so a credit the store leaves out can be found.
  function creditsShownDialog(edition, listing, store, done) {
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    const shown = new Set(listing.credit_ids);
    const boxes = edition.credits.map((credit) => h('div', { class: 'field check' },
      h('input', { id: `lc-${credit.id}`, type: 'checkbox', value: credit.id, checked: shown.has(credit.id) }),
      h('label', { for: `lc-${credit.id}` }, `${credit.person_name}, ${credit.role_label.toLowerCase()}`)));
    const form = h('form', { method: 'dialog', novalidate: true },
      h('p', { class: 'hint' }, `Open the ${edition.format}'s page on ${store.name} and tick the credits it shows. Leave one unticked if the store leaves it out, and the app will point it out.`),
      boxes, error,
      h('div', { class: 'actions' }, h('button', { type: 'button', 'data-dismiss': true, onclick: () => dialog.close() }, 'Cancel'), h('button', { class: 'primary', type: 'submit' }, 'Save')));
    const dialog = AD.dialog(`Credits shown on ${store.name}`, form);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        const creditIds = [...form.querySelectorAll('input[type=checkbox]')].filter((box) => box.checked).map((box) => box.value);
        await AD.call('setListingCredits', { listingId: listing.id, creditIds });
        dialog.close('saved');
        done();
      } catch (problem) {
        error.textContent = problem.message;
        error.hidden = false;
      }
    });
  }

  // A new listing starts as live when the book is, so a back catalogue isn't a row of squares to change by hand.
  async function addListing(page, edition, store, through = null) {
    const out = edition.release_date && edition.release_date > new Date().toLocaleDateString('en-CA');
    const preset = { status: page.book.business_status === 'live' && !out ? 'live' : 'planned', route: 'direct' };
    if (through) Object.assign(preset, { route: 'distributor', via_store_id: through });
    const saved = await listingForm(edition, store, null, page.stores, preset);
    if (saved && store.id === 'store-acx') await offerAcxSpread(page, edition);
    return saved;
  }

  // ACX sends a finished audiobook on to Amazon, Audible and Apple Books. Once it is live there, offer to fill those in.
  async function offerAcxSpread(page, edition) {
    const fresh = await AD.call('book', { id: page.book.id });
    const now = fresh?.editions.find((e) => e.id === edition.id);
    const acx = now?.listings.find((l) => l.store_id === 'store-acx' && l.status === 'live');
    if (!acx) return;
    const missing = page.stores.filter((s) => ['store-kdp', 'store-apple-books'].includes(s.id) && !now.listings.some((l) => l.store_id === s.id));
    if (!missing.length) return;
    const yes = await new Promise((resolve) => {
      const dialog = AD.dialog('Add where ACX sends it?', h('div', null,
        h('p', null, `ACX also sends an audiobook to Amazon, Audible and Apple Books. Mark this one live on ${missing.map((s) => s.name).join(' and ')}, through ACX?`),
        h('div', { class: 'actions' },
          h('button', { type: 'button', onclick: () => dialog.close('no') }, 'Not now'),
          h('button', { type: 'button', class: 'primary', onclick: () => dialog.close('yes') }, 'Add them'))));
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'));
    });
    if (!yes) return;
    try {
      for (const s of missing) await AD.call('saveListing', { edition_id: edition.id, store_id: s.id, status: 'live', route: 'distributor', via_store_id: 'store-acx' });
    } catch (problem) {
      AD.toast(problem.message);
    }
  }

  async function listingForm(edition, store, listing, stores, preset = { status: 'planned', route: 'direct' }) {
    // The places this service can send the book to, each off until the author says it is switched on there (#56).
    const channels = edition.channels?.[store.id] ?? [];
    const on = String(listing?.reaches ?? '').split(',').filter(Boolean);
    const ticks = Object.fromEntries(channels.map((c) => [`reach:${c.id}`, on.includes(c.id)]));
    const withTicks = (fields) => {
      const out = { ...fields };
      const changed = channels.some((c) => `reach:${c.id}` in out);
      const reaches = channels.filter((c) => out[`reach:${c.id}`] ?? ticks[`reach:${c.id}`]).map((c) => c.id).join(',');
      for (const c of channels) delete out[`reach:${c.id}`];
      return changed ? { ...out, reaches } : out;
    };
    const saved = await AD.form({
      title: listing ? `Edit the listing on ${store.name}` : `List this ${edition.format} on ${store.name}`,
      values: { ...(listing ?? preset), ...ticks },
      fields: [
        { name: 'status', label: 'Status', type: 'select', required: true, blank: '(choose)', options: choices(['planned', 'pre-order', 'live', 'pulled']) },
        { name: 'store_item_id', label: 'Its ID on the store', help: 'An ASIN or a store\'s own number.' },
        { name: 'url', label: 'Link', placeholder: 'https://', type: 'url' },
        { name: 'route', label: 'How it gets there', type: 'select', options: [{ value: 'direct', label: 'Directly, from your own account' }, { value: 'distributor', label: 'Through a distributor' }], blank: '(choose)' },
        { name: 'via_store_id', label: 'Which distributor', type: 'select', options: AD.options(stores.filter((s) => s.id !== store.id), (s) => s.name), blank: '(none)' },
        ...channels.map((c) => ({ name: `reach:${c.id}`, label: `${store.name} also sends it to ${c.name}`, type: 'checkbox' })),
        { name: 'publisher_shown', label: 'Publisher name the store shows' },
        { name: 'program', label: 'Program', help: 'Such as an exclusive term.' },
        { name: 'program_exclusive', label: 'The program is exclusive', type: 'checkbox' },
        { name: 'program_from', label: 'Program starts', type: 'date' },
        { name: 'program_until', label: 'Program ends', type: 'date' },
        { name: 'isbn_id', label: 'ISBN used here', type: 'select', options: AD.options(edition.isbns, (i) => i.shown), blank: '(none)' },
        ...(edition.format === 'audiobook'
          ? [{ name: 'recording_id', label: 'Recording live here', type: 'select', options: AD.options(edition.recordings, (r) => `${r.read_by || 'Recording'} (${r.voice})`), blank: '(none)' }]
          : []),
        { name: 'release_date', label: 'Release date on this store', type: 'date' },
        { name: 'notes', label: 'Notes', type: 'textarea' },
      ],
      onSubmit: (fields) => AD.call('saveListing', listing ? withTicks(fields) : { ...withTicks(fields), edition_id: edition.id, store_id: store.id }),
    });
    return saved;
  }

  // ---- The page ----------------------------------------------------------------------------------------------------

  function openCell(page, edition, store, listings) {
    const body = h('div', { class: 'stack' });
    const dialog = AD.dialog(`${cap(edition.format)} on ${store.name}`, body, { wide: true });
    const reopen = () => { dialog.close(); AD.refresh(); };

    for (const listing of listings) {
      body.append(h('section', { class: 'card' },
        h('h3', null, listing.route === 'distributor' ? `Through ${listing.via_name ?? 'a distributor'}` : 'Directly', ' ', h('span', { class: `chip ${listing.status}` }, cap(listing.status))),
        h('dl', { class: 'facts' },
          listing.store_item_id ? [h('dt', null, 'Store ID'), h('dd', { class: 'mono' }, listing.store_item_id)] : null,
          listing.url ? [h('dt', null, 'Link'), h('dd', null, h('a', { href: listing.url, target: '_blank', rel: 'noopener' }, listing.url))] : null,
          listing.program ? [h('dt', null, 'Program'), h('dd', null, `${listing.program}${listing.program_exclusive ? ' (exclusive)' : ''}`)] : null,
          listing.publisher_shown ? [h('dt', null, 'Shows publisher'), h('dd', null, listing.publisher_shown)] : null,
          listing.release_date ? [h('dt', null, 'Release'), h('dd', null, AD.longDate(listing.release_date))] : null),
        h('h3', null, 'Credits shown here'),
        creditsLine(edition, listing, store, reopen),
        h('h3', null, 'Prices today'),
        listing.prices.length
          ? h('ul', { class: 'list' }, listing.prices.map((p) => h('li', { class: 'row' },
            h('span', null, `${p.marketplace}: `, h('strong', { class: 'mono' }, p.shown), h('span', { class: 'note' }, ` since ${p.from_date}`)),
            h('button', { class: 'small', onclick: async () => {
              if (await priceDialog(listing, p)) reopen();
            } }, 'Change'))))
          : h('p', { class: 'note' }, 'No price yet.'),
        h('div', { class: 'row start' },
          h('button', { onclick: async () => { if (await priceDialog(listing, null)) reopen(); } }, 'Set a price'),
          h('button', { onclick: async () => {
            if (!(await listingForm(edition, store, listing, page.stores))) return;
            if (store.id === 'store-acx') await offerAcxSpread(page, edition);
            reopen();
          } }, 'Edit the listing'),
          h('button', { class: 'danger', onclick: async () => {
            if (!(await AD.confirm('Remove this listing and its prices? It waits in the Trash for 30 days, and you can bring it back.', 'Move to the Trash'))) return;
            try { await AD.call('removeListing', { id: listing.id }); reopen(); } catch (problem) { AD.toast(problem.message); }
          } }, 'Remove'))));
    }
    const routes = new Set(listings.map((l) => l.route));
    if (routes.size < 2) {
      body.append(h('p', null, h('button', { class: listings.length ? '' : 'primary', onclick: async () => {
        if (await addListing(page, edition, store)) reopen();
      } }, listings.length ? (listings[0].route === 'direct' ? 'Also list it through a distributor' : 'Also list it directly') : `List it on ${store.name}`)));
    }
    body.append(h('div', { class: 'actions' }, h('button', { onclick: () => dialog.close() }, 'Done')));
  }

  function creditsLine(edition, listing, store, reopen) {
    if (!edition.credits.length) return h('p', { class: 'note' }, 'This edition has no credits yet. Add them on the edition first.');
    const names = edition.credits.filter((c) => listing.credit_ids.includes(c.id)).map((c) => `${c.person_name} (${c.role_label.toLowerCase()})`);
    return h('div', null,
      h('p', { class: listing.credits_recorded ? '' : 'note' }, listing.credits_recorded ? (names.length ? names.join(', ') : 'None. This store shows no credits.') : 'Not written down yet.'),
      h('p', null, h('button', { class: 'small', onclick: () => creditsShownDialog(edition, listing, store, reopen) }, listing.credits_recorded ? 'Change what it shows' : 'Write down what it shows')));
  }

  // A price is always saved whole, so this uses its own small form rather than the changed-fields-only one.
  async function priceDialog(listing, price) {
    return new Promise((resolve) => {
      const error = h('p', { class: 'error', role: 'alert', hidden: true });
      const field = (name, label, value, help, type = 'text') => h('div', { class: 'field' },
        h('label', { for: `p-${name}` }, label), h('input', { id: `p-${name}`, name, type, value: value ?? '', autocomplete: 'off' }), help ? h('p', { class: 'help' }, help) : null);
      const form = h('form', { method: 'dialog', novalidate: true },
        h('p', { class: 'hint' }, 'A new date adds to the history. The same date corrects that day.'),
        field('marketplace', 'Marketplace', price?.marketplace, 'Where this price applies, such as US, UK or DE.'),
        field('currency', 'Currency', price?.currency ?? 'USD', 'Three letters, such as USD, GBP or EUR.'),
        field('amount', 'Price', price?.amount, 'Write it as you would on the store, such as 12.99.'),
        field('fromDate', 'From', AD.todayIso(), null, 'date'),
        error,
        h('div', { class: 'actions' }, AD.quickCalculatorButton(), h('button', { type: 'button', 'data-dismiss': true, onclick: () => dialog.close() }, 'Cancel'), h('button', { class: 'primary', type: 'submit' }, 'Save the price')));
      const dialog = AD.dialog(price ? `Change the ${price.marketplace} price` : 'Set a price', form);
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'saved'));
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const value = (name) => form.elements[name].value.trim();
        try {
          await AD.call('setPrice', { listingId: listing.id, marketplace: value('marketplace'), currency: value('currency').toUpperCase(), amount: value('amount'), fromDate: value('fromDate') });
          dialog.close('saved');
        } catch (problem) {
          error.textContent = problem.message;
          error.hidden = false;
        }
      });
      form.elements.marketplace.focus();
    });
  }

  function gridTable(page) {
    const { grid } = page;
    if (!grid.rows.length) return h('p', { class: 'note' }, 'Add an edition first. Then each store will appear here.');
    const clashKeys = new Set(grid.clashes.filter((c) => c.severity === 'problem').map((c) => c.key));
    return h('div', { class: 'tablewrap', tabindex: '0', role: 'region', 'aria-label': 'Where each edition is sold' }, h('table', null,
      h('caption', { class: 'note' }, 'Editions down the side, stores across the top. An empty square is a gap. "Expected" means a service should put it there; add the listing once you have seen it.'),
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Edition'), grid.stores.map((s) => h('th', { scope: 'col' }, s.name)), grid.places.map((p) => h('th', { scope: 'col' }, p.name)))),
      h('tbody', null, grid.rows.map((row) => {
        const edition = page.editions.find((e) => e.id === row.edition.id);
        return h('tr', null,
          h('th', { scope: 'row' }, cap(row.edition.label), row.edition.release_date ? h('span', { class: 'note nowrap' }, ` · ${row.edition.release_date}`) : null),
          grid.stores.map((store) => {
            const here = row.cells[store.id];
            const shut = row.closed[store.id];
            const expected = !here.length && row.via[store.id];
            const through = expected ? expected.map((f) => f.name).join(' and ') : '';
            if (shut) return h('td', { class: 'cell', title: shut }, h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'visually-hidden' }, shut));
            const bad = here.some((c) => c.clashes.some((k) => clashKeys.has(k)));
            const label = here.length ? `${cap(edition.format)} on ${store.name}: ${here.map((c) => c.status).join(', ')}. Open.` : expected ? `${cap(edition.format)} on ${store.name}: listed via ${through}, expected. Add the listing once you have seen it there.` : `${cap(edition.format)} is not on ${store.name}. List it.`;
            return h('td', { class: `cell ${here.length ? '' : 'gap'} ${bad ? 'has-problem' : ''}` },
              h('button', { class: 'cellbtn', 'aria-label': label, onclick: () => {
                  // A gap goes straight to the form. A square with listings opens what's there, with its prices.
                  const listings = edition.listings.filter((l) => l.store_id === store.id);
                  if (listings.length) openCell(page, edition, store, listings);
                  else addListing(page, edition, store, expected ? expected[0].store_id : row.viaAcx.includes(store.id) ? 'store-acx' : null).then((saved) => saved && AD.refresh());
                } },
                here.length
                  ? [here.map((c) => h('span', { class: 'row start' }, h('span', { class: `chip ${c.status}` }, c.status), c.route === 'distributor' ? h('span', { class: 'note' }, `via ${c.via ?? 'distributor'}`) : null,
                    c.clashes.some((k) => clashKeys.has(k)) ? h('span', { class: 'chip problem' }, 'clash') : null)),
                  here.flatMap((c) => c.prices.map((p) => h('span', { class: 'price mono' }, `${p.marketplace} ${p.shown}`)))]
                  : expected ? h('span', { class: 'note' }, `via ${through} (expected)`) : h('span', { 'aria-hidden': 'true' }, '+')));
          }),
          grid.places.map((place) => {
            const feeds = row.via[place.id];
            const through = feeds ? feeds.map((f) => f.name).join(' and ') : '';
            return feeds
              ? h('td', { class: 'cell', title: `You can't list on ${place.name} yourself. It follows your ${through} listing.` }, h('span', { class: 'note' }, `via ${through} (expected)`))
              : h('td', { class: 'cell' }, h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'visually-hidden' }, 'Not expected there'));
          }));
      }))));
  }

  // The files this edition is uploaded with: where they are on this computer. The app keeps the place, not a copy.
  function uploadFiles(edition) {
    const KINDS = { interior: 'Interior', cover: 'Cover', ebook: 'Ebook file', audio: 'Audio' };
    const kinds = edition.format === 'ebook' ? ['ebook', 'cover'] : edition.format === 'audiobook' ? ['audio', 'cover'] : ['interior', 'cover'];
    let files = {};
    try { files = JSON.parse(edition.upload_files || '{}'); } catch { /* shown as nothing attached */ }
    const change = async (kind, remove) => {
      const answer = await window.desk.attachFile(edition.id, kind, remove);
      if (!answer.ok) AD.toast(answer.message);
      else if (answer.value) AD.refresh();
    };
    return [h('h3', null, 'Upload files'),
      h('ul', { class: 'list' }, kinds.map((kind) => h('li', { class: 'row' },
        h('span', null, h('strong', null, KINDS[kind]), ' ', files[kind] ? h('span', { class: 'note mono', title: files[kind] }, files[kind].split(/[\\/]/).pop()) : h('span', { class: 'note' }, 'none attached')),
        h('span', { class: 'row start' },
          h('button', { class: 'small', 'aria-label': `Choose the ${KINDS[kind].toLowerCase()}`, onclick: () => change(kind, false) }, files[kind] ? 'Change' : 'Choose'),
          files[kind] ? h('button', { class: 'small', 'aria-label': `Forget the ${KINDS[kind].toLowerCase()}`, onclick: () => change(kind, true) }, 'Forget') : null))))];
  }

  async function exportUpload(page) {
    let store = null;
    const picked = await AD.form({
      title: 'Export for upload', submit: 'Choose a folder', values: {},
      hint: 'Makes one folder with this store\'s files and a text file of the details to paste in.',
      fields: [{ name: 'store_id', label: 'Which store', type: 'select', required: true, blank: '(choose)', options: AD.options(page.stores.filter((s) => s.active), (s) => s.name) }],
      onSubmit: (fields) => { store = fields.store_id; return { ok: true }; },
    });
    if (!picked || !store) return;
    const answer = await window.desk.exportUpload(page.book.id, store);
    if (!answer.ok) return AD.toast(answer.message);
    if (!answer.value) return;
    const { missing } = answer.value;
    AD.toast(missing.length ? `Folder made. ${AD.plural(missing.length, 'thing')} still missing, listed at the top of "what to paste.txt".` : 'Folder made. Nothing the app checks for is missing.');
  }

  function editionCard(page, edition) {
    const facts = [
      ['Release', edition.release_date && AD.longDate(edition.release_date)],
      ['Pages', edition.page_count], ['Length', edition.length_minutes && `${edition.length_minutes} minutes`],
      ['Trim size', edition.trim_size], ['Paper', edition.paper],
      ['Cover', cap(edition.cover_status)], ['Final files', cap(edition.files_status)],
      ['Publisher name', edition.publisher_name_id && page.names.publishers.find((p) => p.id === edition.publisher_name_id)?.name],
    ].filter(([, value]) => value);
    return h('section', { class: 'card', 'aria-labelledby': `e-${edition.id}` },
      h('div', { class: 'row' }, h('h3', { id: `e-${edition.id}` }, cap(edition.format), edition.label ? ` — ${edition.label}` : ''),
        h('span', { class: 'row start' }, h('button', { class: 'small', onclick: () => editionForm(page, edition) }, 'Edit'),
          h('button', { class: 'small', onclick: () => removeEdition(page, edition) }, 'Remove'))),
      h('dl', { class: 'facts' }, facts.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, String(v))])),
      h('h3', null, 'Credits'),
      edition.credits.length
        ? h('ul', { class: 'list' }, edition.credits.map((c) => h('li', { class: 'row' },
          h('span', null, h('strong', null, c.person_name), ` · ${c.role_label}`, c.notes ? h('span', { class: 'note' }, ` · ${c.notes}`) : null),
          h('span', { class: 'row start' },
            h('button', { class: 'small', onclick: () => creditForm(edition, c) }, 'Edit'),
            h('button', { class: 'small', onclick: () => AD.act(() => AD.call('removeCredit', { id: c.id }), 'Credit removed.') }, 'Remove')))))
        : h('p', { class: 'note' }, 'No one credited yet.'),
      h('p', null, h('button', { class: 'small', onclick: () => creditForm(edition, null) }, 'Credit someone')),
      h('h3', null, 'ISBNs'),
      edition.isbns.length
        ? h('ul', { class: 'list' }, edition.isbns.map((i) => h('li', null, h('span', { class: 'mono' }, i.shown), ' ',
          h('span', { class: 'note' }, i.issuer === 'store' ? `free from ${i.store_name ?? 'a store'}` : i.issuer === 'given' ? 'given to you' : 'bought'))))
        : h('p', { class: 'note' }, edition.format === 'ebook' || edition.format === 'audiobook' ? 'None. Many stores do not need one.' : 'None yet.'),
      h('p', null, h('button', { class: 'small', onclick: () => isbnForm(edition) }, 'Add an ISBN')),
      uploadFiles(edition),
      edition.format === 'audiobook' ? [
        h('h3', null, 'Recordings'),
        edition.recordings.length
          ? h('ul', { class: 'list' }, edition.recordings.map((r) => h('li', null,
            h('div', { class: 'row' }, h('span', null, h('strong', null, r.read_by || 'Recording'), ' ', h('span', { class: 'chip' }, r.voice),
              r.exclusive ? h('span', { class: 'chip check' }, `exclusive to ${r.exclusive_store_name ?? 'a store'}${r.exclusive_until ? ` until ${r.exclusive_until}` : ''}`) : null,
              r.replacing === 'waiting' ? h('span', { class: 'chip planned' }, 'waiting to be replaced') : null),
            h('button', { class: 'small', onclick: () => recordingForm(edition, r) }, 'Edit')))))
          : h('p', { class: 'note' }, 'No recording yet.'),
        h('p', null, h('button', { class: 'small', onclick: () => recordingForm(edition, null) }, 'Add a recording')),
      ] : null);
  }

  // ---- History: what was changed, and where the book has been listed. ----------------------------------------------------

  const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const day = (iso) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });
  const short = (text) => (text.length > 160 ? `${text.slice(0, 160)}…` : text);

  async function showHistory(book) {
    const { entries } = await AD.call('bookHistory', { id: book.id });
    const undo = async (entry) => {
      if (entry.stale && !(await AD.confirm('This was changed again since. Undoing puts back the older value.', 'Undo'))) return;
      dialog.close();
      await AD.act(() => AD.call('undoChange', { seq: entry.seq }), 'Put back.');
      await showHistory(book);
    };
    const dialog = AD.dialog(`History of ${book.title}`, h('div', null,
      entries.length ? h('ul', { class: 'list history' }, entries.map((e) => h('li', null,
        h('div', { class: 'row' },
          h('div', null,
            h('strong', null, `${e.what}: ${e.kind}`), h('p', { class: 'note' }, [when(e.at), e.by ? `by ${e.by}` : null].filter(Boolean).join(' · ')),
            e.changes.map((c) => h('p', { class: 'change' }, c.from === undefined ? `${c.field} changed` : `${c.field}: ${short(c.from)} → ${short(c.to)}`))),
          e.canUndo ? h('button', { type: 'button', class: 'small', 'aria-label': `Undo this change to ${e.what}`, onclick: () => undo(e) }, 'Undo') : null))))
        : h('p', null, 'Nothing has happened to it yet.'),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => dialog.close() }, 'Done'))), { wide: true, guard: false });
  }

  const listedSection = (listed) => (listed.length ? h('section', { 'aria-labelledby': 'listed' }, h('h2', { id: 'listed' }, 'Where it has been listed'),
    h('div', { class: 'tablewrap' }, h('table', { 'data-name': 'listed' },
      h('thead', null, h('tr', null, ['Date', 'Where', 'What happened'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, listed.map((row) => h('tr', null, h('td', { 'data-sort': row.at }, day(row.at)), h('td', null, row.on), h('td', null, row.what))))))) : null);

  AD.routes.book = async (id) => {
    const [page, names, past] = await Promise.all([AD.call('book', { id }), AD.call('names'), AD.call('bookHistory', { id })]);
    page.names = names;
    page.stores = names.stores;
    const { book } = page;
    const clashes = page.grid.clashes;
    return [
      h('p', { class: 'crumb' }, h('a', { href: '#/books' }, '← Books')),
      h('div', { class: 'row' },
        h('div', null, h('h1', null, book.title), book.subtitle ? h('p', { class: 'lead' }, book.subtitle) : null,
          h('p', { class: 'note' }, [page.series_name ? `${page.series_name}${book.series_number ? ` #${book.series_number}` : ''}` : null, page.pen_name].filter(Boolean).join(' · '), ' ',
            h('span', { class: `chip ${book.business_status === 'live' ? 'live' : ''}` }, cap(book.business_status)))),
        h('span', { class: 'row start' }, h('a', { class: 'button', href: `#/kit/${encodeURIComponent(book.id)}` }, 'Listing kit'), h('button', { type: 'button', id: 'book-history', onclick: () => showHistory(book) }, 'History'), h('button', { onclick: () => editBook(page) }, 'Edit'), h('button', { onclick: () => removeBook(page) }, 'Remove'))),
      clashes.length ? h('section', { class: `card ${clashes.some((c) => c.severity === 'problem') ? 'problem' : 'check'}`, 'aria-labelledby': 'cl' }, h('h2', { id: 'cl' }, `${AD.plural(clashes.length, 'clash', 'clashes')} on this book`),
        h('ul', { class: 'list' }, clashes.map((c) => AD.clashItem(c, { hideOpen: true })))) : null,
      h('section', { 'aria-labelledby': 'grid' }, h('h2', { id: 'grid' }, 'Where it is sold'), gridTable(page)),
      h('section', { 'aria-labelledby': 'eds' },
        h('div', { class: 'row' }, h('h2', { id: 'eds' }, 'Editions'), h('span', { class: 'row start' }, page.editions.length ? h('button', { onclick: () => exportUpload(page) }, 'Export for upload…') : null, h('button', { class: 'primary', onclick: () => editionForm(page, null) }, 'Add an edition'))),
        page.editions.length ? h('div', { class: 'editions' }, page.editions.map((e) => editionCard(page, e))) : h('p', { class: 'note' }, 'No editions yet. An edition is one format of the book: ebook, paperback, hardcover, large print or audiobook.')),
      listedSection(past.listed),
      book.notes ? h('section', { class: 'card' }, h('h3', null, 'Notes'), h('p', null, book.notes)) : null,
    ];
  };
})();
