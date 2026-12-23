'use strict';
// Typed and not saved. Closing the app asks first (guard.js), but a Linux sign-out ends the app without asking it, so what is typed is also kept
// in the library as it is typed, and offered back at the next start. It goes when its window closes: saved, or thrown away.
(() => {
  const { h } = AD;
  const kept = new Map(); // key -> what was typed last time, waiting to be put back
  const SKIP = ['file', 'button', 'submit', 'reset', 'password', 'search', 'hidden'];
  const fields = (dialog) => [...dialog.querySelectorAll('input[id], select[id], textarea[id]')].filter((f) => !SKIP.includes(f.type));
  const ticks = (f) => f.type === 'checkbox' || f.type === 'radio';
  const valueOf = (f) => (ticks(f) ? f.checked : f.value);
  const snapshot = (dialog) => Object.fromEntries(fields(dialog).map((f) => [f.id, valueOf(f)]));
  const words = (f) => ({
    label: f.labels?.[0]?.textContent.replace(/\*/g, '').trim() || f.getAttribute('aria-label') || f.id,
    text: ticks(f) ? (f.checked ? 'yes' : 'no') : f.tagName === 'SELECT' ? f.selectedOptions[0]?.textContent ?? '' : f.value,
  });

  // After the window is up, so that the guard notes what each field held first and counts what is put back as typed.
  const putBack = (dialog, values) => queueMicrotask(() => {
    for (const f of fields(dialog)) {
      if (!(f.id in values) || values[f.id] === valueOf(f)) continue;
      f.focus();
      if (ticks(f)) f.checked = values[f.id]; else f.value = values[f.id];
      for (const type of ['input', 'change']) f.dispatchEvent(new Event(type, { bubbles: true }));
    }
    dialog.querySelector('h2')?.after(h('p', { class: 'note', role: 'status', id: 'draft-back' }, 'Put back from last time. It is not saved yet.'));
    fields(dialog)[0]?.focus();
  });

  function watch(dialog, title) {
    const was = snapshot(dialog);
    if (!Object.keys(was).length) return;
    // A fresh start has no hash, and "#/" is that same first screen.
    const place = location.hash.replace(/^#\/?$/, '');
    // The same window, on the same screen, holding the same things before anything was typed: the same record.
    const key = JSON.stringify([title, place, was]);
    let timer = null;
    let stored = false;
    const drop = () => { if (stored) window.desk.call('dropDraft', { key }); stored = false; };
    const write = () => {
      const now = snapshot(dialog);
      const changed = fields(dialog).filter((f) => now[f.id] !== was[f.id]);
      if (!changed.length) return drop();
      stored = true;
      return window.desk.call('keepDraft', { key, title, place, values: now, shown: changed.map(words) });
    };
    for (const type of ['input', 'change']) dialog.addEventListener(type, () => { clearTimeout(timer); timer = setTimeout(write, 250); });
    dialog.addEventListener('close', () => { clearTimeout(timer); drop(); });
    const last = kept.get(key);
    if (last) { kept.delete(key); stored = true; putBack(dialog, last.values); }
  }

  async function offer() {
    const drafts = await AD.call('drafts');
    if (!drafts.length) return;
    for (const draft of drafts) kept.set(draft.key, draft);
    const dialog = AD.dialog('Not saved last time', h('div', { class: 'stack' },
      h('p', null, 'The app closed before this was saved. Open the same window again and it is filled in.'),
      drafts.map((draft) => h('section', null,
        h('h3', null, draft.title),
        h('ul', null, draft.shown.map((s) => h('li', null, `${s.label}: ${s.text}`))),
        h('p', { class: 'row start' },
          h('button', { type: 'button', 'data-draft': 'go', onclick: () => { dialog.close(); location.hash = draft.place || '#/'; } }, 'Go there'),
          h('button', { type: 'button', 'data-draft': 'drop', onclick: (event) => {
            window.desk.call('dropDraft', { key: draft.key });
            kept.delete(draft.key);
            const section = event.target.closest('section');
            section.remove();
            if (!dialog.querySelector('section')) dialog.close();
          } }, 'Throw away')))),
      h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => dialog.close() }, 'Later'))), { guard: false });
  }

  AD.drafts = { offer, watch };
})();
