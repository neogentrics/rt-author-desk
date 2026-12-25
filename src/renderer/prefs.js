'use strict';
// Preferences: a window with its sections listed down the left and the chosen section's settings on the right, as RT Story Tracker's and RT Markdown
// Reader's are. It is as tall as what is showing (and scrolls on the right when that is more than the app window), it closes on Escape or a click
// outside it, the focus goes into it when it opens, and back to what had it when it closes. Everything changes the moment it's picked, so there is
// nothing to apply and nothing to lose. The one field that is only saved when you leave it (how many backups to keep) is saved when the window
// closes too, however it closes. The themes, the looks and colour-safe colours are the suite's, and so is this way of doing it.
(() => {
  const { h } = AD;
  const { BACKUP_EVERY, DEFAULT_SETTINGS, LIMITS } = window.ADThemes;

  // Everything out: the library as JSON, a spreadsheet for each kind of thing, and each original report, in a new folder.
  AD.exportAll = async ({ quiet = false } = {}) => {
    try {
      const result = await window.desk.exportAll();
      if (!result.ok) throw new Error(result.message);
      if (!result.value) return;
      const { counts, reports, folder } = result.value;
      const said = `Exported ${AD.plural(counts.books, 'book')}, ${AD.plural(counts.editions, 'edition')} and ${AD.plural(counts.listings, 'listing')}${reports ? `, and ${AD.plural(reports, 'report')}` : ''} to ${folder}. The folder is open.`;
      if (!quiet) AD.toast(said);
      return said;
    } catch (problem) {
      if (!quiet) AD.toast(problem.message);
      return problem.message;
    }
  };

  // Backs up now, from the File menu or Go to, without opening Preferences unless a folder is still to be chosen.
  AD.backUpNow = async () => {
    try {
      const status = await window.desk.backupStatus();
      if (!status.ok) throw new Error(status.message);
      if (!status.value.folder) {
        AD.toast('Choose a folder for your backups first.');
        AD.openPreferences('backups');
        return;
      }
      AD.toast('Backing up…');
      const result = await window.desk.backupNow();
      if (!result.ok) throw new Error(result.message);
      AD.toast(`Backed up to ${result.value.file}.`);
    } catch (problem) {
      AD.toast(problem.message);
    }
  };

  // `section` is one of SECTIONS below; anything else opens the first.
  AD.openPreferences = async (section = 'appearance') => {
    document.getElementById('preferences')?.remove();
    const opener = document.activeElement; // the focus goes back to it when this closes
    let settings = await window.desk.settings();
    // Every change goes through setLook, which tells the page, the menu and anything else showing the look. This window follows it below.
    const change = async (changes) => { await AD.setLook(changes); };

    const field = (label, control, help) => h('div', { class: 'field' }, h('label', { for: control.id }, label), control, help ? h('p', { class: 'help' }, help) : null);
    const options = (table, extra = {}) => [...Object.entries(extra), ...Object.entries(table)].map(([key, item]) => h('option', { value: key }, item.label));
    const picker = AD.lookPicker('pref-picker'); // the suite's one picker: colours, look and typeface
    const safe = h('input', { id: 'pref-safe', type: 'checkbox', onchange: (e) => change({ colorSafe: e.target.checked }) });
    const updates = h('input', { id: 'pref-updates', type: 'checkbox', onchange: (e) => change({ autoUpdate: e.target.checked }) });
    // App Link: off until this is ticked. The list below it is the apps that are linked, each with a button to take the link away.
    const link = h('input', { id: 'pref-applink', type: 'checkbox', onchange: async (e) => { await change({ appLink: e.target.checked }); await showLinks(); } });
    const linkNote = h('p', { class: 'help', role: 'status', id: 'pref-applink-note' });
    const linked = h('ul', { id: 'pref-linked', class: 'list' });
    const showLinks = async () => {
      const state = await window.desk.appLink();
      if (!state) return;
      link.checked = state.on;
      linkNote.textContent = state.safe ? '' : 'This computer has no safe place to keep the key that a link needs, so no app can be linked here.';
      linked.replaceChildren(...state.linked.map((app) => h('li', { class: 'row start' }, h('span', null, app.name),
        h('button', { type: 'button', class: 'small', 'aria-label': `Remove the link with ${app.name}`, onclick: async () => { await window.desk.removeAppLink(app.id); await showLinks(); } }, 'Remove'))));
      if (!state.linked.length) linked.replaceChildren(h('li', { class: 'help' }, state.on ? 'No apps are linked.' : 'Nothing is listening while this is off.'));
    };
    const [low, high] = LIMITS.textSize;
    const size = h('input', { id: 'pref-size', type: 'range', min: String(low), max: String(high), step: '1' });
    size.addEventListener('input', () => change({ textSize: Number(size.value) }));
    const sizeText = h('output', { for: 'pref-size' });
    const lookHelp = h('p', { class: 'help', id: 'pref-surface-note' });

    // ---- Backups ----
    const folder = h('span', { class: 'backup-folder' });
    const every = h('select', { id: 'pref-backup-every', onchange: (e) => change({ backupEvery: e.target.value }) }, options(BACKUP_EVERY));
    const keep = h('input', { id: 'pref-backup-keep', type: 'number', min: String(LIMITS.backupKeep[0]), max: String(LIMITS.backupKeep[1]), onchange: (e) => change({ backupKeep: Number(e.target.value) }) });
    const note = h('p', { class: 'help', role: 'status' });
    const showBackups = async () => {
      folder.textContent = settings.backupFolder || 'No folder chosen yet';
      every.value = settings.backupEvery;
      keep.value = String(settings.backupKeep);
      try {
        const { ok, value, message } = await window.desk.backupStatus();
        if (!ok) throw new Error(message);
        note.textContent = value.error ? `The last backup had a problem. ${value.error}` : value.last ? `Last backup: ${new Date(value.last).toLocaleString()}` : 'No backups yet.';
      } catch (problem) {
        note.textContent = problem.message;
      }
    };
    const chooseFolder = async () => {
      const result = await window.desk.chooseBackupFolder();
      if (!result.ok) { note.textContent = result.message; return; }
      settings = result.value;
      showBackups();
    };
    const exported = h('p', { class: 'note', role: 'status', id: 'export-note' });
    const backupNow = async () => {
      note.textContent = 'Backing up…';
      const result = await window.desk.backupNow();
      if (result.ok) await showBackups();
      else note.textContent = result.message;
    };
    const restore = async () => {
      const picked = await window.desk.pickBackup();
      if (!picked.ok) { note.textContent = picked.message; return; }
      if (!picked.value) return;
      const b = picked.value;
      const made = new Date(b.createdAt).toLocaleString();
      const yes = await AD.confirm(`This backup was made ${made}${b.version ? ` by version ${b.version}` : ''}. It holds ${AD.plural(b.holds.books, 'book')}, ${AD.plural(b.holds.editions, 'edition')} and ${AD.plural(b.holds.listings, 'listing')}. Restoring replaces your library with it, and the app starts again. Your library as it is now is not deleted: it is kept in a folder beside it, so a restore can be undone.`, 'Restore and restart');
      if (!yes) return;
      const done = await window.desk.restoreBackup();
      if (!done.ok) note.textContent = done.message;
    };

    // The look can also be changed from the View menu while this is open.
    const followMenu = (event) => { settings = event.detail; refresh(); };
    document.addEventListener('ad:look', followMenu);

    const refresh = () => {
      picker.update(settings);
      safe.checked = settings.colorSafe;
      updates.checked = settings.autoUpdate;
      showLinks();
      size.value = String(settings.textSize);
      sizeText.textContent = `${settings.textSize} px${settings.textSize === DEFAULT_SETTINGS.textSize ? ' (usual)' : ''}`;
      showBackups();
      lookHelp.textContent = AD.lookNote(settings) || 'The themes, looks and typefaces are the same as in the other Recon Towers apps. A look works over every theme.';
    };

    // The sections, in the order they are listed. Each is a heading and what is under it; the settings and their words are the ones this window has always had.
    // Connect Claude: off until ticked, read only, and money only if the second box is ticked too.
    const claudeOn = h('input', { id: 'pref-claude', type: 'checkbox', onchange: (e) => claudeDid(window.desk.setClaude({ on: e.target.checked })) });
    const claudeMoney = h('input', { id: 'pref-claude-money', type: 'checkbox', onchange: (e) => claudeDid(window.desk.setClaude({ money: e.target.checked })) });
    const claudeNote = h('p', { class: 'note', role: 'status', id: 'pref-claude-note' });
    const claudeApps = h('p', { class: 'row start' });
    async function claudeDid(asked, said = '') {
      const answer = await asked;
      if (!answer.ok) { claudeNote.textContent = answer.message; return; }
      const now = answer.value;
      claudeOn.checked = now.on;
      claudeMoney.checked = now.money;
      claudeOn.disabled = claudeMoney.disabled = !now.supported;
      claudeNote.textContent = now.error || now.why || said;
      const add = (target, name, found, added) => h('button', { type: 'button', disabled: !found, onclick: () => claudeDid(window.desk.addToClaude(target), `Added to ${name}. Restart it to see it there.`) }, added ? `Add to ${name} again` : `Add to ${name}`);
      claudeApps.replaceChildren(...(now.supported ? [
        add('desktop', 'Claude Desktop', now.desktop.found, now.desktop.added), add('code', 'Claude Code', now.code.found, now.code.added),
        now.desktop.added || now.code.added ? h('button', { type: 'button', onclick: () => claudeDid(window.desk.removeFromClaude(), 'Removed from Claude\u2019s apps.') }, 'Remove from Claude\u2019s apps') : null,
      ] : []).filter(Boolean));
    }
    claudeDid(window.desk.claude());

    const SECTIONS = [
      { id: 'appearance', label: 'Appearance', body: () => [
        h('div', { class: 'prefs-sample', inert: true }, // a picture of the colours: nothing in it can be pressed, focused or read out
          h('span', { class: 'chip live' }, 'live'), h('span', { class: 'chip check' }, 'check'), h('span', { class: 'chip problem' }, 'fix'),
          h('button', { class: 'primary', type: 'button' }, 'A button'), h('a', { href: '#/' }, 'A link')),
        h('h4', null, 'Look'),
        h('div', { class: 'field' }, picker.node, lookHelp),
        h('div', { class: 'field check' }, safe, h('label', { for: 'pref-safe' }, 'Colour-safe colours'),
          h('p', { class: 'help' }, 'Blue, orange and purple instead of green, amber and red, so they stay apart with colour blindness.')),
        h('p', { class: 'row start' }, h('button', { type: 'button', id: 'pref-customize', onclick: () => { dialog.close(); AD.openCustomize(); } }, 'Customize Theme…'),
          h('span', { class: 'help' }, 'Your own accent, panel and background colours.')),
        h('h4', null, 'Text'),
        h('div', { class: 'field' }, h('label', { for: 'pref-size' }, 'Text size'), h('div', { class: 'prefs-range' }, size, sizeText)),
        h('p', { class: 'row start' }, h('button', { type: 'button', id: 'pref-usual', onclick: () => change({ theme: DEFAULT_SETTINGS.theme, themeMode: DEFAULT_SETTINGS.themeMode, surface: DEFAULT_SETTINGS.surface, colorSafe: DEFAULT_SETTINGS.colorSafe, crystalBlue: DEFAULT_SETTINGS.crystalBlue, uiFont: DEFAULT_SETTINGS.uiFont, textSize: DEFAULT_SETTINGS.textSize, brand: DEFAULT_SETTINGS.brand }) }, 'Back to the usual')),
      ] },
      { id: 'backups', label: 'Backups', body: () => [
        h('p', { class: 'help' }, 'A backup is one file with your whole library and the key that opens it. It is not secret: anyone who has the file can open it with this app, so keep it where only you can reach. Nothing is backed up until you choose a folder.'),
        h('div', { class: 'row start' }, folder, h('button', { type: 'button', id: 'backup-choose', onclick: chooseFolder }, 'Choose folder…')),
        field('How often', every, 'A backup is only made when something has changed.'),
        field('Keep the newest', keep, 'Older backups in that folder are removed. Only files this app made are ever touched.'),
        h('div', { class: 'row start' }, h('button', { type: 'button', id: 'backup-now', onclick: backupNow }, 'Back up now'), h('button', { type: 'button', id: 'backup-restore', onclick: restore }, 'Restore from a backup…')),
        note,
        h('h4', null, 'Get it all out'),
        h('p', { class: 'help' }, 'Everything you have entered, as one JSON file and a spreadsheet for each kind of thing, and each report you imported as it was. It goes into a new folder inside the one you choose. Nothing secret is in it.'),
        h('div', { class: 'row start' }, h('button', { type: 'button', id: 'export-all', onclick: async () => {
          // A message at the foot of the page would sit behind this window, so it is said here.
          exported.textContent = '';
          exported.textContent = (await AD.exportAll({ quiet: true })) ?? '';
        } }, 'Export everything…')),
        exported,
      ] },
      { id: 'updates', label: 'Updates', body: () => [
        h('div', { class: 'field check' }, updates, h('label', { for: 'pref-updates' }, 'Look for new versions by itself'),
          h('p', { class: 'help' }, 'About every six hours, while the app is open, it asks GitHub whether a newer version has been released. Nothing from your library goes with the question. Turn this off and the app contacts no one. Help, then Check for Updates, still works whenever you choose.')),
      ] },
      { id: 'claude', label: 'Claude', body: () => [
        h('div', { class: 'field check' }, claudeOn, h('label', { for: 'pref-claude' }, 'Let Claude read my library'),
          h('p', { class: 'help' }, 'Books, editions, store listings, prices and clashes. It can change nothing, and it only works while this app is open. What Claude reads is sent to Anthropic as part of your conversation with it.')),
        h('div', { class: 'field check' }, claudeMoney, h('label', { for: 'pref-claude-money' }, 'Also let it read sales and royalties'),
          h('p', { class: 'help' }, 'What was earned and paid, by currency and month.')),
        claudeApps,
        claudeNote,
      ] },
      { id: 'applink', label: 'App Link', body: () => [
        h('div', { class: 'field check' }, link, h('label', { for: 'pref-applink' }, 'Let other Recon Towers apps link with this one'),
          h('p', { class: 'help' }, 'Off until you turn it on, and while it is off nothing listens. When it is on, another Recon Towers app can ask to link, and nothing is linked unless you click Link here. Linked apps can see that this app is open. This app shares none of your books, sales, royalties, accounts or logins over App Link.')),
        linkNote,
        h('h4', null, 'Linked apps'),
        linked,
      ] },
    ];

    // A list of tabs down the left: the one chosen is the one the Tab key lands on, and the arrow keys move through the rest.
    const tabs = new Map();
    const panes = new Map();
    const show = (id) => {
      const wanted = SECTIONS.find((one) => one.id === id) ?? SECTIONS[0];
      for (const one of SECTIONS) {
        const on = one === wanted;
        tabs.get(one.id).setAttribute('aria-selected', String(on));
        tabs.get(one.id).tabIndex = on ? 0 : -1;
        panes.get(one.id).hidden = !on;
      }
      body.scrollTop = 0;
      return wanted;
    };
    const onTabKey = (event, at) => {
      const step = { ArrowDown: 1, ArrowUp: -1, Home: -at, End: SECTIONS.length - 1 - at }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      const next = SECTIONS[(at + step + SECTIONS.length) % SECTIONS.length];
      show(next.id);
      tabs.get(next.id).focus();
    };
    SECTIONS.forEach((one, at) => {
      tabs.set(one.id, h('button', { type: 'button', role: 'tab', id: `prefs-tab-${one.id}`, 'aria-controls': `prefs-pane-${one.id}`, onclick: () => show(one.id), onkeydown: (event) => onTabKey(event, at) }, one.label));
      panes.set(one.id, h('section', { class: 'prefs-pane', id: `prefs-pane-${one.id}`, role: 'tabpanel', 'aria-labelledby': `prefs-tab-${one.id}`, hidden: true }, h('h3', null, one.label), ...one.body()));
    });
    const body = h('div', { class: 'prefs-panes' }, ...panes.values());

    const dialog = h('dialog', { id: 'preferences', class: 'prefs-window rt-window', 'aria-labelledby': 'prefs-title' },
      h('div', { class: 'prefs-head' }, h('h2', { id: 'prefs-title' }, 'Preferences'),
        h('button', { type: 'button', id: 'prefs-x', class: 'tb-btn', 'aria-label': 'Close', title: 'Close', onclick: () => dialog.close() }, AD.icon('close'))),
      h('div', { class: 'prefs-body' },
        h('div', { class: 'prefs-nav', role: 'tablist', 'aria-label': 'Preferences sections', 'aria-orientation': 'vertical' }, ...tabs.values()),
        body),
      h('div', { class: 'prefs-foot' },
        h('button', { type: 'button', id: 'prefs-help', onclick: () => { dialog.close(); AD.openHelp(); } }, 'Help Center'),
        h('button', { type: 'button', id: 'prefs-done', class: 'primary', onclick: () => dialog.close() }, 'Done')));
    // A click on the dim part outside the window closes it, but only when it started there too: dragging along a slider or through some text and letting go
    // outside must not.
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => { pressedOutside = event.target === dialog; });
    dialog.addEventListener('click', (event) => { if (event.target === dialog && pressedOutside) dialog.close(); });
    document.body.append(dialog);
    refresh();
    show(section);
    dialog.showModal();
    tabs.get(SECTIONS.some((one) => one.id === section) ? section : SECTIONS[0].id).focus(); // the focus goes into the window, onto the section that is showing
    // However it closes (Done, the cross, Escape or a click outside), what was typed in the one field that is only saved when it is left is saved too, so it is
    // never silently lost. An empty or impossible number is not saved: the setting keeps the number it had.
    const saveKeep = () => {
      const typed = Number(keep.value);
      if (keep.value.trim() !== '' && Number.isInteger(typed) && typed !== settings.backupKeep) change({ backupKeep: typed });
    };
    dialog.addEventListener('close', () => {
      saveKeep();
      document.removeEventListener('ad:look', followMenu);
      picker.destroy();
      dialog.remove();
      // Back to what had the focus (a toolbar button is drawn again now and then, so it is found by its name if the old one has gone).
      const back = opener?.isConnected ? opener : opener?.id && document.getElementById(opener.id);
      if (back && !document.querySelector('dialog[open]')) back.focus();
    });
  };
})();
