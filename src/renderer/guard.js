'use strict';
// Closing never loses work, the owner's rule for every Recon Towers app. The shared part is recon-core's close-guard/forms.js: a window of this
// app where something was typed or changed asks before Esc, Cancel, closing the app or a restart throws it away. What was saved is already in
// the library, so there is nothing else to save on the way out.
(() => {
  const { guardForms } = window.module.exports;
  delete window.module;
  const { h } = AD;
  const ask = () => new Promise((resolve) => {
    const dialog = AD.dialog('Throw away what you typed?', h('div', { id: 'guard-ask' },
      h('p', null, 'It has not been saved.'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'danger', id: 'guard-discard', onclick: () => dialog.close('yes') }, 'Throw away'),
        h('button', { type: 'button', class: 'primary', id: 'guard-keep', autofocus: true, onclick: () => dialog.close('no') }, 'Keep editing'))), { guard: false });
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'));
  });
  const report = () => window.desk.reportUnsaved(AD.forms.holding());
  AD.forms = guardForms({ ask, onChange: () => report() });
  window.desk.onCloseSave(async () => {
    const ok = await AD.forms.confirmAll();
    await new Promise((resolve) => setTimeout(resolve, 0)); // a closed window drops its kept copy (drafts.js) on the next turn
    return ok;
  });
  report();
})();
