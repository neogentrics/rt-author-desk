'use strict';
// Lists you can arrange, and right-click menus. Every table on a screen gets sorting by any column, a choice of which columns show
// and their order (by dragging a heading, or in the Columns box), remembered for each list. Right-clicking a row, or the menu key
// on it, offers what the row already offers, where you would look for it.
(() => {
  const { h } = AD;
  const { columnOrder, compareCells } = window.ADArrange;
  const view = document.getElementById('view');

  const load = (key) => { try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; } };
  const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));

  function arrange(table) {
    const head = table.tHead?.rows;
    const body = table.tBodies[0];
    // Only a plain grid: one row of headings and as many cells in every row.
    if (!head || head.length !== 1 || !body || !body.rows.length) return;
    const headings = [...head[0].cells];
    if (headings.length < 2 || [head[0], ...body.rows].some((row) => row.cells.length !== headings.length || [...row.cells].some((c) => c.colSpan > 1))) return;

    const names = headings.map((c) => c.textContent.trim());
    const screen = (location.hash || '#/').split('/')[1] || 'desk';
    const key = `list:${screen}:${[...names].sort().join('|')}`;
    const cells = [head[0], ...body.rows].map((row) => [...row.cells]);
    const rows = [...body.rows];
    let kept = load(key);

    const draw = () => {
      const order = columnOrder(names, kept.order);
      const hidden = new Set(kept.hidden ?? []);
      for (const [at, row] of [head[0], ...rows].entries()) {
        row.append(...order.map((i) => cells[at][i]));
        order.forEach((i) => { cells[at][i].hidden = Boolean(names[i]) && hidden.has(names[i]); });
      }
      const by = names.indexOf(kept.sort?.name);
      const sorted = by < 0 || !names[by] ? rows : rows.map((row, at) => [row, at])
        .sort(([, a], [, b]) => compareCells(cells[a + 1][by].textContent, cells[b + 1][by].textContent, kept.sort.direction) || a - b)
        .map(([row]) => row);
      body.append(...sorted);
      headings.forEach((heading, i) => {
        if (i === by) heading.setAttribute('aria-sort', kept.sort.direction);
        else heading.removeAttribute('aria-sort');
      });
    };
    const keep = (change) => { kept = { ...kept, ...change }; save(key, kept); draw(); };

    const move = (name, before) => {
      const now = columnOrder(names, kept.order).map((i) => names[i]).filter((n) => n !== name);
      now.splice(before === null ? now.length : now.indexOf(before), 0, name);
      keep({ order: now });
    };

    headings.forEach((heading, i) => {
      const name = names[i];
      if (!name) return;
      // Up, then down, then as the list came.
      const button = h('button', { type: 'button', class: 'sort', onclick: () => {
        const was = kept.sort?.name === name ? kept.sort.direction : null;
        keep({ sort: was === null ? { name, direction: 'ascending' } : was === 'ascending' ? { name, direction: 'descending' } : null });
      } }, name);
      heading.replaceChildren(button);
      heading.draggable = true;
      heading.addEventListener('dragstart', (event) => { event.dataTransfer.setData('text/x-column', name); event.dataTransfer.effectAllowed = 'move'; });
      heading.addEventListener('dragover', (event) => { if (event.dataTransfer.types.includes('text/x-column')) event.preventDefault(); });
      heading.addEventListener('drop', (event) => {
        const from = event.dataTransfer.getData('text/x-column');
        if (!from || from === name) return;
        event.preventDefault();
        move(from, name);
      });
    });

    const columns = () => {
      const list = h('ul', { class: 'list' });
      const dialog = AD.dialog('Columns', h('div', null, list,
        h('div', { class: 'actions' },
          h('button', { type: 'button', onclick: () => { keep({ order: [], hidden: [], sort: null }); fill(); } }, 'Put back as it was'),
          h('button', { type: 'button', class: 'primary', 'data-dismiss': true, onclick: () => dialog.close() }, 'Done'))), { guard: false });
      const fill = () => {
        const order = columnOrder(names, kept.order).map((i) => names[i]).filter(Boolean);
        const hidden = new Set(kept.hidden ?? []);
        list.replaceChildren(...order.map((name, at) => h('li', null, h('div', { class: 'row' },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !hidden.has(name), disabled: !hidden.has(name) && hidden.size >= order.length - 1,
            onchange: (e) => { if (e.target.checked) hidden.delete(name); else hidden.add(name); keep({ hidden: [...hidden] }); fill(); } }), ' ', name),
          h('span', { class: 'row start' },
            h('button', { type: 'button', class: 'small', disabled: at === 0, 'aria-label': `Move ${name} earlier`, onclick: () => { move(name, order[at - 1]); fill(); } }, 'Earlier'),
            h('button', { type: 'button', class: 'small', disabled: at === order.length - 1, 'aria-label': `Move ${name} later`, onclick: () => { move(name, order[at + 2] ?? null); fill(); } }, 'Later'))))));
      };
      fill();
    };

    const wrap = table.closest('.tablewrap') ?? table;
    wrap.before(h('p', { class: 'list-tools' }, h('button', { type: 'button', class: 'small', onclick: columns }, 'Columns')));
    draw();
  }

  const arrangeAll = () => {
    for (const table of view.querySelectorAll('table:not([data-arranged])')) {
      table.dataset.arranged = 'yes';
      arrange(table);
    }
  };
  // Screens, and parts of screens, are drawn at any time: each new table is arranged as it appears.
  new MutationObserver(arrangeAll).observe(view, { childList: true, subtree: true });

  // ---- Right-click menus. ----

  let menu = null;
  const close = (back) => {
    if (!menu) return;
    menu.remove();
    menu = null;
    back?.focus();
  };

  view.addEventListener('contextmenu', (event) => {
    // In a box for typing, the computer's own menu is the useful one.
    if (event.target.closest('input, textarea, select')) return;
    const row = event.target.closest('tbody tr, ul.list > li');
    if (!row) return;
    const items = [...row.querySelectorAll('a[href], button')].filter((el) => !el.disabled && !el.closest('[hidden]') && !el.closest('details:not([open]) > :not(summary)'))
      .map((el) => ({ label: el.getAttribute('aria-label') ?? (el.matches('a') ? `Open ${el.textContent.trim()}` : el.textContent.trim()), run: () => el.click() }))
      .concat((row.menuExtras ?? []).map(([label, run]) => ({ label, run })));
    const first = [...row.cells ?? []].find((c) => !c.hidden)?.textContent.trim();
    if (first) items.push({ label: `Copy "${first.length > 40 ? `${first.slice(0, 40)}…` : first}"`, run: () => window.desk.copyText(first).then((a) => AD.toast(a.ok ? 'Copied.' : a.message)) });
    if (!items.length) return;
    event.preventDefault();
    close();
    const back = document.activeElement;
    menu = h('div', { class: 'context-menu', role: 'menu', 'aria-label': 'Actions for this row' },
      items.map((item) => h('button', { type: 'button', role: 'menuitem', tabindex: '-1', onclick: () => { close(back); item.run(); } }, item.label)));
    document.body.append(menu);
    // The menu key has no pointer: the menu opens at the row.
    const box = row.getBoundingClientRect();
    const x = event.clientX || box.left + 24;
    const y = event.clientY || box.bottom;
    menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - menu.offsetWidth - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - menu.offsetHeight - 4))}px`;
    menu.firstChild.focus();
    menu.addEventListener('keydown', (e) => {
      const buttons = [...menu.children];
      const at = buttons.indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: buttons.length - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); buttons[(to + buttons.length) % buttons.length].focus(); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(back); }
    });
  });
  document.addEventListener('pointerdown', (event) => { if (menu && !menu.contains(event.target)) close(); }, true);
  window.addEventListener('blur', () => close());
  window.addEventListener('hashchange', () => close());
  window.addEventListener('resize', () => close());
})();
