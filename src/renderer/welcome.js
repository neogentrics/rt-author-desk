'use strict';
// The first run: a short welcome with three ways to begin, shown once, to a library with nothing in it. Whichever way is chosen (or if it
// is just closed), it isn't shown again. Everything it offers can be found again later in the menus and in Help.
(() => {
  const { h } = AD;

  // The welcome has to fit in the window whole, whatever the window's size, the text size, the font and the look. It takes the first
  // of these layouts that fits: as designed; side by side; without the two paragraphs of explanation; the choices by their names alone.
  const LAYOUTS = [[], ['split'], ['brief'], ['brief', 'terse']];
  const fit = (dialog) => {
    for (const layout of LAYOUTS) {
      dialog.classList.remove(...LAYOUTS.flat());
      dialog.classList.add(...layout);
      if (dialog.scrollHeight <= dialog.clientHeight) return;
    }
  };

  AD.welcome = () => {
    const seen = () => window.desk.saveSettings({ welcomed: true });
    const choose = (then) => () => { dialog.close(); then(); };
    const option = (title, text, then, primary = false) => h('button', { type: 'button', class: `choice${primary ? ' primary' : ''}`, onclick: choose(then) },
      h('strong', null, title), h('span', null, text));

    const dialog = AD.dialog('Welcome to RT Author Desk', h('div', { class: 'stack welcome-body' },
      h('p', { class: 'lead' }, 'The business side of being an author, on your own computer: your books, where they are sold, what they cost, and what needs you. Everything stays on this computer, and nothing you enter is ever sent anywhere.'),
      h('p', { class: 'ask' }, 'How would you like to begin?'),
      h('div', { class: 'choices' },
        option('Start my own catalog', 'Add your first book. A title is enough to begin.', () => AD.addBook(), true),
        option('Bring in my books from a file', 'If you keep a list in a spreadsheet or in Notion, bring it in as a CSV file.', () => AD.importBooks()),
        option('Look around a made-up catalog first', 'A short tour of a sample catalog. Nothing in it is yours, and leaving puts everything back.', () => AD.startTour())),
      h('p', { class: 'note' }, 'You can find all of this again later: Help, then Help Center, has the tour and a guide for everything.'),
      h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => dialog.close() }, "I'll look around myself"))));
    dialog.addEventListener('close', seen);
    dialog.classList.add('welcome-dialog');
    const refit = () => fit(dialog);
    const look = new MutationObserver(refit); // the theme, look, font and text size are all set on the root element
    look.observe(document.documentElement, { attributes: true });
    window.addEventListener('resize', refit);
    document.fonts.addEventListener('loadingdone', refit);
    dialog.addEventListener('close', () => {
      look.disconnect();
      window.removeEventListener('resize', refit);
      document.fonts.removeEventListener('loadingdone', refit);
    });
    refit();
  };

  // Shown to a new, empty library that hasn't been welcomed. A library that already has books is never greeted, and is marked so.
  AD.maybeWelcome = async (settings) => {
    if (settings?.welcomed) return;
    try {
      const home = await AD.call('desk');
      if (!home.isEmpty) { await window.desk.saveSettings({ welcomed: true }); return; }
      AD.welcome();
    } catch { /* no welcome is no harm */ }
  };
})();
