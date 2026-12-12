# Looks reach the whole app

Solid, Metallic, Glass and Crystal are the suite's looks (recon-theme). Each look finishes a part **by the class name the part wears**, and a part with another name gets no finish. Nothing warns about it: this app once had a toolbar and a side panel that changed with the look, and a page of cards that did not. (RT Audio Studio 1.5.0 had the same, and recon-theme issue 13 asks for one shared answer. This is only this app's side.)

## What wears which name

| Surface of this app | Wears | Where it is set |
|---|---|---|
| The toolbar, the side panel | `.toolbar`, `.sidebar` (the suite's names, as they were) | `index.html` |
| A card, the box round a table | `.card` + `popover` | `AD.h` in `dom.js` (`PANELS`): every card is made by `h()`, so it is one line, not forty |
| The theme button's pop-up | `popover` + `theme-pop` (the app's own placing) | `toolbar.js` |
| Every window made by `AD.dialog`, About | `dialog.shortcuts` | `dom.js`, `about.js` |
| Preferences | `dialog.shortcuts` + `prefs-window` | `prefs.js` |
| Go to | `.palette` | `palette.js` |
| The chosen row (a side panel link, a Go to place, a Help Center guide, a section in Preferences) | `.row-selected` (Crystal finishes it) | `app.js`, `palette.js`, `help.js`, `prefs.js` |
| The chosen look or theme | `.seg` and `button.active` | `toolbar.js`, `look.js` |
| A main button | `.big-btn` (added to every `.primary`) | `dom.js` |

## Left plain on purpose

- The small status labels (live, check, fix), the squares of the store grid and their red edge: the colour they carry has to read the same in every look.
- The quiet buttons that sit on a card (Edit, Remove, Dismiss, the + in a grid square): the suite gives a look to the toolbar's buttons and a dialog's main button, and these stay plain, as `test/theme.test.cjs` lists.

## Two things a look does that a card has to put right

- A look paints a rim over the colour of a panel's border. A card's coloured edge says something (a problem, something to check, good news), so `style.css` puts the colour back with an extra `:root` to win over the look's selector.
- A dialog's shadow is long, because a dialog floats. A card sits in the page, so its shadow is short; a long one fell on the main button beside a table and took its words under the suite's 4.7 to 1. The look's own top line and glow are kept, through their tokens (`--g-line`, `--m-line-hi`, `--c-edge`, `--c-glow`).

## How it is kept true

- `test/looks-reach.test.cjs` (quick, no browser): every surface above wears its name; no renderer file has a `style` attribute, an inline background, border or shadow, or an id rule using the `background` shorthand (it beats every look); the look files load in order.
- `test/looks.test.cjs`, *each look changes every surface* (needs a display; `npm run test:looks`): for each look, in a light theme and a dark one, paints each surface on its own screen and fails if it comes out exactly as Solid has it.
- The same file's contrast test measures the words on every screen over every look in every theme, cards included.

## Adding a surface

Give it the suite's name for what it is. If it is a panel of its own, add it to `PANELS` in `dom.js` (or give it the name where it is made), add a row to `SURFACE_PARTS` in `test/looks.test.cjs`, and run the look test.
