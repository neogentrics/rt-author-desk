'use strict';
// The Quick calculator button, for the places where sums are done. What it opens is decided in main/quick-calculator.js.
(() => {
  const { h } = AD;

  const say = { recon: 'Opening Recon Calculator…', system: 'Opening your calculator…', page: 'Recon Calculator\'s download page is opening in your browser.' };

  function ask() {
    const answer = (choice) => { dialog.close(); press(choice); };
    const dialog = AD.dialog('Which calculator?', h('div', { class: 'stack' },
      h('p', null, 'Recon Calculator isn\'t on this computer. You can install it, or use the calculator this computer already has. Your answer is remembered, and Recon Calculator opens by itself once it is installed.'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => dialog.close() }, 'Cancel'),
        h('button', { type: 'button', id: 'qc-install', onclick: () => answer('install') }, 'Install Recon Calculator'),
        h('button', { type: 'button', class: 'primary', id: 'qc-system', onclick: () => answer('system') }, 'Use this computer\'s calculator'))));
  }

  async function press(choice) {
    const result = await window.desk.quickCalculator(choice);
    if (!result) return;
    if (result.ask) ask();
    else if (result.problem) AD.toast(result.problem);
    else if (say[result.opened]) AD.toast(say[result.opened]);
  }

  AD.quickCalculatorButton = () => h('button', { type: 'button', 'data-quick-calc': '', onclick: () => press() }, 'Quick calculator');
  AD.quickCalculatorChange = () => h('button', { type: 'button', id: 'qc-change', onclick: () => press('forget') }, 'Choose a different calculator…');
})();
