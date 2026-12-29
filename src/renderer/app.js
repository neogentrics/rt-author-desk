'use strict';
// The router: the address after # picks the screen, and every screen is a function in AD.routes that returns what to show.
(() => {
  const { h } = AD;
  const view = document.getElementById('view');
  const nav = document.getElementById('nav');
  let drawing = 0;
  let lastHash = null;
  let opened = false; // the first screen is drawn without taking the focus, so the first Tab reaches the skip link and the toolbar

  // The sidebar, the View menu and Go to all read the same list of screens.
  const { SCREENS } = window.ADScreens;
  const LINKS = SCREENS.map((screen) => [screen.hash, screen.label]);
  const EARLY = new Set(SCREENS.filter((screen) => screen.early).map((screen) => screen.hash));

  function where() {
    const [, name = '', id] = (location.hash || '#/').split('/');
    return { name: name === 'book' || name === 'kit' || LINKS.some(([key]) => key === name) ? name : '', id: id ? decodeURIComponent(id) : null };
  }

  function drawNav(current, problems, binned = 0) {
    const section = current === 'book' ? 'books' : current === 'kit' ? 'launch' : current;
    nav.replaceChildren(...LINKS.map(([key, text]) => h('li', null,
      h('a', { href: `#/${key}`, 'aria-current': key === section ? 'page' : null },
        text, key === 'clashes' && problems ? h('span', { class: 'count', 'aria-label': `${problems} to fix` }, problems) : null,
        key === 'trash' && binned ? h('span', { class: 'tally', 'aria-label': `${binned} in the Trash` }, binned) : null,
        // Money is the next release's work, started early. It is real and tested, and it says so.
        EARLY.has(key) ? h('span', { class: 'tally', title: 'Early: not yet checked against real reports from every store' }, 'early') : null))));
  }

  AD.refresh = async function refresh() {
    const mine = ++drawing;
    const { name, id } = where();
    const moved = location.hash !== lastHash;
    lastHash = location.hash;
    try {
      const [content, clashes, binned] = await Promise.all([AD.routes[name](id), AD.call('clashes'), AD.call('trash')]);
      if (mine !== drawing) return; // a newer draw has started, so this one is out of date
      drawNav(name, clashes.filter((c) => c.severity === 'problem').length, binned.length);
      view.replaceChildren(...[].concat(content).filter(Boolean)); // a screen may leave a section out as null
      if (moved) {
        document.scrollingElement.scrollTo(0, 0); // a new screen starts at its top (the page scrolls, not the screen)
        if (opened) view.focus({ preventScroll: true }); // a new screen takes the focus, so a screen reader says where you are
      }
      opened = true;
      document.title = `${view.querySelector('h1')?.textContent || 'RT Author Desk'} · RT Author Desk`;
    } catch (problem) {
      if (mine !== drawing) return;
      drawNav(name, 0);
      view.replaceChildren(h('h1', null, 'That did not work'), h('p', { class: 'error', role: 'alert' }, problem.message),
        h('p', null, h('a', { href: '#/' }, 'Back to the Desk')));
    }
  };

  window.addEventListener('hashchange', AD.refresh);

  // Where you were, so the app opens there again. The made-up catalog is not somewhere to come back to.
  const PLACE = 'rtad.place';
  window.addEventListener('hashchange', () => { if (!AD.state.sample) localStorage.setItem(PLACE, location.hash); });
  async function returnToPlace() {
    const place = localStorage.getItem(PLACE);
    if (location.hash || !place || AD.state.sample) return;
    const book = /^#\/(?:book|kit)\/(.+)$/.exec(place);
    if (book) {
      try { await AD.call('book', { id: decodeURIComponent(book[1]) }); } catch { return; } // it has been removed since
    }
    history.replaceState(null, '', place);
  }

  // Skip to the page moves the focus there. It must not change the address, which would draw another screen.
  document.querySelector('.skip').addEventListener('click', (event) => {
    event.preventDefault();
    view.focus();
  });

  // What changed, shown once after an update, and from Help at any time. The shared window is made when it is shown and taken away when it
  // is closed, so that no window sits in the page while nobody is reading it.
  AD.showWhatsNew = async (onStart) => {
    try {
      const said = await window.desk.whatsNew({ onStart });
      if (!said || (!said.notes && onStart) || document.getElementById('whatsNew')) return;
      const whatsNew = window.RTWhatsNew.create({ openOnline: () => window.desk.openReleases() });
      const box = document.getElementById('whatsNew');
      box.addEventListener('close', () => box.remove(), { once: true });
      whatsNew.show({ heading: `What\u2019s new in RT Author Desk ${said.version}`, entries: said.notes?.entries ?? [] });
    } catch { /* no notes is no harm */ }
  };

  // The menu bar names what to do, and this does it.
  window.desk.onMenu((name, where) => {
    if (name === 'preferences') AD.openPreferences();
    else if (name === 'help') AD.openHelp(where);
    else if (name === 'tour') AD.startTour();
    else if (name === 'whats-new') AD.showWhatsNew(false);
    else if (name === 'update-status') AD.updateCard.update(where);
    else if (name === 'made-arrived') { AD.toast('RT Press sent a finished book. It is waiting on your Desk.'); if (['', '#', '#/'].includes(location.hash)) AD.refresh(); }
    else if (name === 'new-book') AD.addBook();
    else if (name === 'import-books') AD.importBooks();
    else if (name === 'import-sales') AD.importSales();
    else if (name === 'export-all') AD.exportAll();
    else if (name === 'backup-now') AD.backUpNow();
    else if (name === 'palette') AD.openPalette(where ?? '');
    else if (name === 'about') AD.openAbout();
    else if (name === 'customize-theme') AD.openCustomize();
    else if (name === 'look') {
      // The look was changed from the menu, so the page follows it, and so does Preferences if it is open.
      AD.applyLook(where);
      document.dispatchEvent(new CustomEvent('ad:look', { detail: where }));
    } else if (name === 'go') {
      const screen = SCREENS.find((item) => item.key === where);
      if (screen) location.hash = screen.hash ? `#/${screen.hash}` : '#/';
    }
  });

  (async () => {
    // How it looks comes first, so nothing is drawn in the wrong colours.
    let settings = null;
    try {
      await AD.loadThemes();
      settings = await window.desk.settings();
      AD.applyLook(settings);
    } catch { /* the stylesheet's own colours are fine */ }
    try {
      const info = await window.desk.info();
      const { library } = info;
      AD.platform = info.platform;
      AD.drawToolbar(); // again, now that the shortcuts can be written the way this computer writes them
      AD.updateCard.update(info.update);
      AD.state.sample = Boolean(info.sample);
      AD.drawBars();
      if (!library.ok) {
        drawNav('', 0);
        view.replaceChildren(h('h1', null, 'Your library could not be opened'), h('p', { class: 'error', role: 'alert' }, library.message),
          h('p', { class: 'note' }, 'Nothing has been changed. Your files are still where they were.'));
        return;
      }
    } catch (problem) {
      view.replaceChildren(h('h1', null, 'Something went wrong'), h('p', { class: 'error', role: 'alert' }, problem.message));
      return;
    }
    await returnToPlace();
    await AD.refresh();
    if (AD.themeNotice) AD.toast(AD.themeNotice, 12000);
    if (!AD.state.sample) {
      AD.maybeWelcome(settings);
      AD.drafts.offer().catch(() => {}); // a library that cannot say has nothing to offer
      AD.showWhatsNew(true);
    }
  })();
})();
