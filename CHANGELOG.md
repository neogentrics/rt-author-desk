# Changelog

All notable changes to RT Author Desk are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). Test builds before 1.0.0 are numbered `1.0.0-alpha.1` and so on.

## [Unreleased]

## [1.16.0] - 2026-12-28

### In short

- **Sales from a file.** Bring in what a card reader or your own website says you sold, instead of typing each sale.
- **Nothing twice.** A sale already in your list is left out, and an import can be undone.

### Added

- **Bring in sales from a file** on Direct sales and in the File menu: match the columns, say which book and edition each product is, check what will be added, and accept. ISBNs and titles with their format are matched by themselves. Refunds, returns and free copies are left out with the reason. A Help page explains it.

### Changed

- The suite’s theme 0.14.1 (recon-theme): hint text in empty boxes follows the theme.

## [1.15.1] - 2026-12-26

### In short

- **One colour per theme.** The sidebar highlight and New Book now match the theme you picked.
- **Theme window.** It is now the same size as Preferences, Help and About.
- **Update check.** When GitHub is busy, the app says so in plain words.

### Changed

- The suite’s newer themes (recon-theme 0.14.0): each theme has one colour on its bars, Storm (dark) is a plain grey, and Metallic buttons have a clearer edge.
- What’s new wears the theme’s look (recon-core 0.11.2).

### Fixed

- The main window could use a second accent colour, different from the theme chosen.
- The Theme window was a narrow column that did not grow with the app. It is now the size of the other windows and has a Close button.
- When GitHub had too many requests to answer, the update check showed its error number. It now asks GitHub’s release pages instead, and if that fails too says to try again later.

## [1.15.0] - 2026-12-25

### In short

- **Support us on Patreon.** About has a button that opens the Recon Towers page in your own browser.
- **One window size.** Preferences, Help and About are the same size and grow with the app.

### Added

- **Support us on Patreon** in About. It opens in your browser, asks for nothing and unlocks nothing.

### Changed

- Preferences, Help and About take the suite's one pop-up size (recon-theme 0.13.0), worked out from the app's window.

### Fixed

- In a book's store grid, the ring round the square under the pointer no longer runs through its "+".
- A book's page no longer scrolls sideways past its own window.

## [1.14.0] - 2026-12-24

### In short

- **Every colour in light and dark.** Light, Dark or Auto is now a choice of its own, above fourteen colours.
- **New looks.** Metallic, Neon Glow, Retro CRT, Holographic, Carbon and Matte are drawn again, so the bars look quite different.
- **Buttons you can read** in every colour and look, switched-off ones too.

### Changed

- With the Metallic, Neon, Retro, Holographic or Carbon fiber look, the bars are drawn the look's own way and a panel colour you chose does not show on them. The app says so where you pick.
- The themes are the suite's 14 colour families (recon-theme 0.12.0). Your theme keeps its light or dark until you pick Auto.
- Some older themes are gone and open as the colour that replaces them: Dusk as Plum, Aero as Storm, Evergreen as Forest. The app says so once.

## [1.13.1] - 2026-12-24

### In short

- **Nothing fetched for spell check.** On Windows and Linux the app no longer downloads a spelling dictionary from Google.

### Fixed

- On Windows and Linux, a new copy of the app downloaded a spelling dictionary from Google's servers, although the app says it only goes online to look for updates. Nothing you typed was sent. The built-in spell checker is now off there, so misspelled words are no longer underlined. A Mac uses its own spell checker and downloads nothing.

## [1.13.0] - 2026-12-24

### In short

- **History of a book.** See every change to a book, its editions, listings and prices, and undo one.
- **Where it has been listed.** Each book shows when it went up on each store, at what price, and when it was pulled.
- **Where you left off.** The app opens on the screen you were on, with the book list filtered as you left it.

### Added

- **History** on a book: what changed, when, from what to what, and whether an import or RT Press made the change. **Undo** puts one change back through the same checks as typing it, and asks first if the value has changed again since.
- A table of where each book has been listed, with prices and dates.
- The app reopens on the screen or book you left, and keeps the filter on the list of books.
- Search (Ctrl+K) finds words in a listing's notes.

### Changed

- Changes made before this version are listed by which fields changed, without the old values, because they were not kept.

## [1.12.1] - 2026-12-24

### In short

- **Screens use the whole window.** Lists, tables and cards grow with the window instead of stopping part of the way across.
- **Bigger pop-ups on a bigger screen.** Forms grow with the window, and Preferences, Help and About are now one size.
- **Every button answers the pointer.** The filled ones, such as Save and Add, now change under the pointer too.

### Fixed

- The work area stopped at a fixed width, leaving a large empty strip at full screen. Running text still keeps a readable line.
- Pop-ups stayed one small size however large the window was. About is now the same size as Preferences and Help.
- Filled and red buttons looked the same with the pointer over them.
- The app's name was written again at the top of the sidebar, under the title bar that already shows it.

## [1.12.0] - 2026-12-24

### In short
- **Find anything.** Ctrl+K now finds editions, ISBNs, stores, accounts, people and notes, listed by kind.
- **Saved views.** Keep a filter of your books under a name, with a button on the Desk.
- **Your lists, your way.** Sort by any column, choose and reorder columns, and right-click a row.
- **Finished books from RT Press.** A linked RT Press (2.12.0 or later) can send one over; it waits on your Desk for you to accept.

### Added

- Search across everything from **Go to**.
- A card on the Desk for finished books sent by RT Press over App Link: accept to set the edition's page count, trim size, files and ISBN, or dismiss.
- **Show only some books** on Books, and saved views of it.
- Sorting, a **Columns** box and drag to reorder on every list laid out in columns, remembered for each list.
- A right-click (or menu key) menu on the rows of lists.
- A test that every screen fits a small window at double size.

## [1.11.0] - 2026-12-24

### In short
- **Campaigns.** Your ads and promotions, each with its dates and budget.
- **Results.** What a campaign cost, beside what the book earned over the same dates.
- **Audience.** Your mailing list, followers and downloads over time.

### Added

- **Promotion**, a new screen: campaigns for a book or for all of them, spending typed in or brought in from an ad report by matching its columns, and counts of an audience, typed or from a file.
- Campaign spending is counted in Profit and in the year's summary, as advertising.

### Changed

- Royalty reports give months, so a campaign's earnings are those of the whole months it ran in, and the screen says so.

## [1.10.0] - 2026-12-23

### In short
- **Launch plans.** Tasks worked back from your release date, which move when the date moves.
- **Listing kits.** One description, keywords and categories for each book, with a Copy button for every store.
- **Nothing forgotten.** What is holding up a launch shows on the Desk, covers first.

### Added

- **Launch**, a new screen: a dated plan for each book, from a starter plan or your own template, and release spacing rules that warn when two books come out too close.
- **Listing kit** for each book: your text once, a version for any store that needs its own, each store's limits, and your own checklist for each store, ticked per edition.
- **Holding up a launch** on the Desk: tasks that are late or due within a fortnight.

### Fixed

- **Go to** lists every command again when there are more than 60.

## [1.9.0] - 2026-12-23

### In short
- **Direct sales.** Sales you make yourself, events, and the printed copies you hold.
- **A year for your accountant.** Save a year's money in and out as a spreadsheet file.
- **Looks you can see.** Looks now dress the whole window, and High Contrast buttons have outlines.

### Added

- **Direct sales**, a new screen: sales at signings, tables and your own site; events with what they cost; and author copies bought, given away or lost, with the stock and what each copy cost. The money is counted in Profit.
- **Year-end summary**: choose a year on Profit and save money in and out by category and month. It gives no tax advice.
- **Read-through** on Profit: copies sold of each book in a series beside the first.

### Changed

- The suite's themes are v0.8.0: the looks can be seen on every colour and reach the whole window, and High Contrast draws a line round every button.

## [1.8.0] - 2026-12-23

### In short
- **Costs and profit.** Type in what your books cost and see what each one made.
- **When it paid for itself.** Each book shows the month it broke even.
- **Shared costs.** Keep them apart, or split them between your books.

### Added

- **Costs and profit**, a new screen (Profit in the sidebar). Costs for a book, a series or the whole business, with the date, kind and a note of where the receipt is.
- **Money received** that sales reports do not show, such as page reads or sales at a table.
- Profit for the business, each book and each series: sales from your reports, plus money received, less costs. Each currency on its own, for one year or all of them.
- Costs for a series or the business are kept apart, split equally, or split by what each book earned.
- A removed cost waits in the Trash for 30 days, and costs are in the export and in backups. A receipt file itself stays where it is.

## [1.7.0] - 2026-12-23

### In short
- **A business checklist.** The jobs of setting up and running your publishing business, with a list to start from.
- **What waits for what.** A job shows which others have to come first.
- **Dates and costs.** Jobs that are due show on the Desk, and costs are totalled.

### Added

- **Checklist**, a new screen. Each job has its part of the list, a status, a date it is due, a cost, notes and the jobs it waits for. **Add the starter list** puts in the jobs most authors meet; it is a reminder, not legal or tax advice.
- Open jobs due in the next 14 days, or overdue, are listed on the Desk.
- What is still to pay and what was paid are totalled, one total for each currency.
- A removed job waits in the Trash for 30 days, and jobs are in the export and in backups.
- The practice catalog has a few jobs in it.

## [1.6.0] - 2026-12-23

### In short
- **Accounts.** Keep a list of every service your publishing uses, with what it costs and when it renews.
- **Renewals on the Desk.** One is shown from 30 days before it is due.
- **What’s new.** After an update, this window tells you what changed. It is also under Help.

### Added

- **Accounts.** A list of every service your publishing uses: what it is for, the login email, account number, plan, status and priority, what it costs and when it renews. There is **no place for passwords**: the locked vault is not built yet.
- **What it all costs a year**, one total for each currency, and renewals on the Desk from 30 days before, until the date is moved on.
- A removed account waits in the Trash for 30 days, and accounts are in the export and in backups.
- **What’s new** opens once after an update with what changed, and is under Help at any time.

## [1.5.1] - 2026-12-23

### Fixed

- The calculator had no royalty card for Amazon KDP hardcovers, so it could work out a hardcover's printing cost and then not say what it earns. It has one now, read on KDP's own page.
- A black ink KDP paperback of 109 or 110 pages was charged a few cents too much to print. KDP's flat figure runs to 110 pages on Amazon.com.
- A KDP paperback price above $250, which KDP does not accept, is no longer offered.

## [1.5.0] - 2026-12-23

### Added

- Connect Claude (Windows): an opt-in setting that lets Claude Desktop or Claude Code read your books, editions, listings, prices and clashes while the app is open. It cannot change anything, and sales and royalties need a second switch. Not yet tried with a real Claude app (#62).
- Upload files: point each edition at its interior, cover, ebook or audio file, give the book a description and keywords, and "Export for upload" makes one folder for a store with those files and a text file of the details to paste in, listing what is missing (#48).
- Where services send your books: tick the places a listing is also sent to (ACX fills its own), and the book page shows them as "via ... (expected)", with places you can't list on yourself, such as Walmart and libraries, in locked columns. Stores and names lists them, and Clashes warns when two services can put the same edition in one place (#56).
- Readers for Google Play Books' Sales Transaction report and Draft2Digital's detail report, built from each store's list of columns and marked as not yet checked on a real file (#67). Kobo, Apple Books and ACX publish no such list, so their reports still go through Match your columns.
- The calculator can start from a book: choose an edition and its pages, trim and price are filled in, and for Amazon KDP paperbacks and hardcovers in US dollars the printing cost is worked out from KDP's published table, showing the sum and where it came from (#64).

## [1.4.0] - 2026-12-23

### Changed

- If the app is ended without being asked (a Linux sign-out does this), what you had typed and not saved is offered back at the next start. It is kept inside your library, not in a separate file.
- Closing never loses work: if you typed or changed something in a window, Esc, Cancel, closing the app and restarting for an update now ask whether to keep editing or throw it away. A window you didn't touch just closes.
- There is now a Fedora `.rpm` beside the `.deb` and the AppImage, and the AppImage no longer needs libfuse2 installed by hand.
- On Windows, the installer and the portable file now need Windows 10 version 22H2 (build 19045) or later, 64-bit, and not a server edition. They say so and change nothing on anything older. A copy already installed keeps working, and is not offered updates it can't run.

### Fixed
- The calendar lists releases that are already out, under what is coming, instead of saying nothing is dated (#63).
- The Help Center grows and shrinks with the window, has a close button, a solid background and slim scrollbars (#66).
- Preferences keeps one size, so its tabs stay put, and the page behind an open window no longer scrolls (#59, #60).
- "Add an edition" no longer overlaps the cards below it (#57).
- "Which book is this?" opens with the book already chosen when its title matches exactly and there is only one edition it can be (#65).
- Cards take the Crystal and Metallic looks, instead of staying flat (#41).
- The Quick calculator looks for RT Calculator by its new name, also in its usual install folder, and links to its current download page.
- A square in "Where it is sold" is a dash when that store doesn't take that format, for example ACX for anything but audiobooks. Amazon's audiobook square is reached through ACX, and once a book is live on ACX you are offered to mark it live on Amazon and Apple Books too (#51).
- A new listing starts as Live when the book is already Live and out (#54).
- ISBNs can be changed and removed. One typed with its hyphens is shown that way, and 979-8 numbers are grouped properly (#53).
- Bringing in books: a second row for the same title adds its format instead of being dropped, Pages, Trim size and ISBN columns are brought in, and a series number that isn't a number is pointed out (#52).
- Importing a sales report no longer takes a "Store" column for the country, or counts the heading line as a row (#52).
- Matching a sale offers only editions of the same format, and can add the edition if there isn't one (#54).
- The Audiobooks screen shows each book's series and number (#54).
- A store that takes only audiobooks, such as ACX, is no longer offered for an ebook or a printed edition ([#47](https://github.com/neogentrics/rt-author-desk/issues/47)).
- **Where it is** on a new book listed Planned twice (#47).
- **Export everything** in Preferences now says what was exported and where the new folder is (#49).
- In High Contrast the toolbar buttons have an edge again, and looks and typefaces sit side by side instead of one per row (#49).
- The window comes back on the screen it was on, maximized if it was, including after restoring from a backup ([#50](https://github.com/neogentrics/rt-author-desk/issues/50)).

## [1.3.0] - 2026-12-22

Typefaces and your own fonts, a look behind every screen, and a new version that says so with the suite's card.

### Added
- **A new version now says so with the suite's update card.** A card at the bottom of the window says **Version 1.3.0 is ready to install** with **Restart to update** and **Later** (on a Mac, and with the Linux .deb, **Version 1.3.0 is available** with **Open the download page**). **Later** puts it away until you next start the app or a newer version comes, and leaves a small dot on the Help button. It does not take the keyboard: Tab reaches its buttons and Escape means Later. Colours come from your theme, and a test measures its words and edges in every theme and every look. It is the same card in every Recon Towers app.
- **Help, then Restart to Update (version)** is there whenever a version is downloaded and ready, so Later never takes the way back.
- **Six more typefaces, and your own.** Preferences and the theme button now have one picker for the colours, the look and the typeface, the same as the other Recon Towers apps. Besides this app's own fonts there are Atkinson Hyperlegible Next, Lexend and OpenDyslexic (made to be easier to read), Literata and JetBrains Mono. **Add a font…** takes a font file of your own (woff2, woff, ttf or otf): it is kept in this app's own folder on your computer and never sent anywhere, and you are responsible for its licence. The font you had chosen stays as it was.
- **The look now reaches behind every screen,** not only the bars and panels, and gently under the pages you read. Solid stays plain, and High Contrast stays flat.
- **Crystal's blue version** (blue, with orange buttons) is a choice beside Crystal.

### Changed
- **One updater for every Recon Towers app.** The checking, the background download and Restart to update are now the suite's own updater (recon-core v0.7.0), the same in every app, so a fix is made once. Your "Look for new versions by itself" setting, the Help menu's Check for Updates and what the card says are this app's, as before. A test build (1.3.0-alpha.1) is still offered test builds, and a release only releases.
- **The strips under the toolbar that told you about an update are gone.** There were three: "Version … is downloading", "Version … is ready" with Restart to update, and "Version … is available" with the download link. The card above replaces the last two. Nothing is shown while a version downloads, as the suite asks. **Check for Updates** still answers in a dialog, and on a Mac and the .deb it now has an **Open the download page** button.
- **The Windows portable build now tells you about a new version instead of trying to update itself.** A single file run from anywhere can't replace itself, so it shows the update card with a button to the download page, as the Mac app and the Linux .deb do. The installed app and the Linux AppImage still update on their own.
- **A closed console can no longer get in the way of an update.** The updater's own log lines now go through a logger that carries on when the console is gone.
- The suite's theme files are now v0.7.0.

## [1.2.6] - 2026-12-18

### Fixed
- **The Windows installer no longer fails when the app is open.** Setup and the uninstaller now say that RT Author Desk is open and let you choose **Retry** (which asks the app to close) or **Cancel**; an app with a window open is never closed by force. If the old uninstaller fails, Setup offers to install over the old copy instead of showing an error code. **Restart to update** now closes the app first and starts the installer once it has closed. Your library is not touched.
- **Dates are no longer a day ahead in the evening.** West of UTC, something imported or removed late in the day was shown with tomorrow's date: on the Money screen's list of imports, on the books you brought in, in the Trash, and in "You already imported this exact file on". They now show the date where you are. Nothing stored has changed, and no date you typed is touched.
- **The stray word "null"** no longer appears in the window for bringing books in from a CSV file.
- **Sales with no ISBN are no longer lumped together as one book.** When a report had no ISBN or store number for its rows, **Which book is this?** showed every such book as one question, under the first book's title. Each title is now asked about on its own (and each author, or ebook and audiobook, where the report says), and your answer is remembered for that title only. A filler such as N/A or a dash counts as no ISBN. A title that matches one of your books is still not credited until you say so.
- **The Welcome window fits in the app's window.** On first start it was taller than the window, with its own scrollbar and the **I'll look around myself** button cut off. It now lays itself out to fit: side by side, and in a small window or with large text it leaves out some of the explanation. The text is never made smaller. A test checks it at the usual and the smallest window size, in every theme and look, in every font and at larger text sizes.

## [1.2.5] - 2026-12-15

### Added
- **Quick calculator,** a button on the Calculator, Money and Royalties screens and where you set a price. It opens Recon Calculator if it is on this computer. If it is not, you are asked once: open its download page, or use the calculator your computer already has. **Choose a different calculator**, on the Calculator screen, asks again. Recon Calculator has to be a version that says it is installed; the alphas out today don't yet, so for now you get the question.

## [1.2.4] - 2026-12-15

Preferences is a proper window, there are nine looks, and App Link is here, off until you turn it on. Nothing in your library changes. **One thing does not work yet:** RT Story Tracker's *Link all* starts apps in a newer way than this version reads, so to link with it, turn App Link on in Preferences first.

### Added
- **Five more looks:** Neon Glow, Matte, Retro CRT, Holographic and Carbon. The suite's theme files are now v0.6.0.
- **App Link, off until you turn it on.** Preferences has a new **App Link** switch. While it is off, which is how it starts, nothing in this app listens and no other Recon Towers app can reach it. Turned on, another app can find this one, and ask to link. **Nothing is linked unless you click Link in this app**: another app's "Link all" can open this app and ask, and cannot answer for you. Preferences lists the apps that are linked, each with **Remove**. Where this computer has no safe place to keep the key a link needs, nothing is linked.
- **Nothing from your library goes over App Link.** Your books, sales, royalties, accounts and logins are never sent over App Link, linked or not, and this app takes no documents from other apps yet. A test fails if the code that answers App Link could reach the library.
- **Crystal, a fourth look**, beside Solid, Metallic and Glass: cut and bright, with facets of light over a cast of the theme's own colour. It is in Preferences, the theme button and the View menu.
- A Help guide, **App Link: working with the other Recon Towers apps**.

### Changed
- **A library the updater uses was updated** (semver 7.8.6) for a published advisory.
- **Preferences is now a proper window, with its sections down the left.** **Appearance**, **Backups**, **Updates** and **App Link**, one at a time, instead of one long list. The window is as tall as the section showing, so a short section is a short window. **Escape**, **Done**, the cross and a click outside it all close it. The focus goes into the window when it opens (on the section showing) and back to the button that opened it when it closes. The arrow keys, Home and End move through the sections. It has a **Help Center** button, as RT Story Tracker's and RT Markdown Reader's do. **No setting was added, removed or renamed, and every saved choice loads as before.** **How many backups to keep** is the one field that is saved when you leave it, and it is saved when the window closes too, however it closes, so a click outside can't lose what you typed. Tests now check every section for names, labels, headings, control sizes, keyboard order and the focus ring, and measure it in every theme and every look.
- **The themes are one plain list that wraps, as in RT Markdown Reader.** In the theme button's pop-up and in Preferences, each theme is a button with its colours and its name, in groups under their headings, with **Auto** first and the one in use marked. The drop-down is gone, and nothing inside the list scrolls by itself. Which themes there are, and what each one does, has not changed. A test checks that the list holds every theme, in order, with nothing scrolling inside it.
- **Buttons stand apart from the theme in every theme and look.** A button takes a colour from across the wheel from the theme's own, so the toolbar's buttons and a dialog's main button are easy to find. A test measures that each of these buttons stands out, in every theme and every look.

## [1.2.3] - 2026-12-07

Updates work. **If you have 1.2.2 or earlier on Windows or as the Linux AppImage, download this version from the Releases page and install it by hand once.** Those versions cannot find it themselves. Your library stays as it is.

### Fixed
- **The app never found an update on Windows or as the Linux AppImage.** It asked in a way that no released version could match, and failed quietly. It now finds the newest release. A Mac and the `.deb` were not affected: they ask another way.

## [1.2.2] - 2026-12-07

A new set of themes shared with the other Recon Towers apps, a Metallic finish, and a store grid whose problem squares are easy to see. Nothing in your library changes.

### Fixed
- **A price typed with a decimal comma is no longer saved a hundred times too big.** Typing `12,50` saved 1,250.00. It is now read as 12.50, in a listing's price, the calculator and your own rate cards. What could mean two numbers, such as `1,234`, is refused with the reason. **If you have typed a price with a comma before, check it:** it is on the book's listing, and **Change** puts it right.
- **A problem square in the store grid is easy to see in every theme.** It was marked only by a tint, which all but disappeared on Red, High Contrast, Crimson, Scarlet and Plum, and was faint on several more. It now has a solid ring in the problem colour as well.

### Changed
- **The themes are now the Recon Towers suite's shared package** (recon-theme v0.4.0). There are 26 themes and **Auto** (what was Follow System), grouped in the theme button's pop-up, in Preferences and in the View menu. Light and Dark are now **Paper** and **Night**, and the first ten take the suite's colours, so they look a little different. New here: Cyber, Obsidian, Ocean, Azure, Evergreen, Crimson, Scarlet, Solar, Aero Sky and two colour-blind friendly themes.
- **Metallic** joins Solid and Glass as a finish on top of any theme but High Contrast. View has a **Look** menu in place of the Glass tick.
- **Your saved look is carried over, once.** This app's Evergreen is now **Evergreen Soft** (the new Evergreen is a different, deeper green). Blue/Orange is the same theme under the shared name. **Aero** used to be see-through by itself: if you used it, **Glass** is turned on so it still is, and you can turn it off.
- **Customize Theme** works as before on every theme but High Contrast. A filled button now takes exactly the colour you pick, with black or white words on it. Your colour used as links and marks on the page is still changed only as much as it takes to be read.
- **Built on Electron 45.5.0** (from 45.4.1).
- **A build tool was updated** to close a hole in it (cross-spawn 7.1.2). It is used to make the installers and is not part of the app you download.

## [1.2.1] - 2026-11-27

Readers for two more stores' sales reports: Barnes & Noble Press and Lulu. **Neither has been checked on a real file yet.** Each was built from the store's own description of its report
and tested on made-up files, so compare the totals with the store's own. The money screens are still marked early.

### Added
- **Barnes & Noble Press's sales report** (early). Choose the Excel file with Import a report. It was **built from the columns B&N Press's help page lists and tested on made-up files, so it is still to be confirmed on a
  real one**. Columns are found by their headings, and a needed one that is missing stops the import and names it.
  - Two currencies: your royalty is counted in the currency B&N pays you in, and each list price is kept in the currency the copy was sold in (database step 12). The print cost is only kept when the two are the same, because the report does not say which it is in.
  - Net Units Sold times Unit Royalty is checked against Total Royalty on every row. A row that disagrees is named, imported only by someone who says they know, and stays flagged. Nothing is changed to make it agree.
  - There is one row for each book, day and list price. A later download with more copies on a row updates it instead of counting it twice, and Undo puts the earlier figures back. Other figures for the same row are set aside and shown.
  - The report does not say what has been paid, and B&N's payments report is not read yet, so these earnings show as not paid yet.
- **Lulu's sales report** (early). Choose the CSV with Import a report. It was **built from Lulu's own description of the report and tested on made-up files, so it is still to be confirmed on a
  real one**. Columns are found by their headings, and a needed one that is missing stops the import and names it.
  - A sale with more than one payee is in the report once for each. Only your lines are saved, and the app asks which payee is you when it can't tell. The date order is asked for only when no date in the file settles it.
  - A newer download holds the same sales again. A sale that has since been paid is updated, nothing is counted twice, an older file never makes a paid sale unpaid, and a different amount that the file does not newly mark as paid is set aside and shown. Undo puts the earlier figures back.
  - What Lulu marks as paid counts as paid. Its converted amounts show in the currency you are paid in, with what it says it paid kept apart from its estimate.
  - Refunds are taken off, your own purchases and Lulu's "other revenue" are marked, and each line keeps its payee (database step 11; all of it is in the export).
  - Lulu's report has no ISBN, so a book is matched by Lulu's Product ID.

### Changed
- **The same months are not taken twice.** Sales read with Match your columns and sales read by the app's own reader don't know each other's rows, so importing the same store's months both ways is now refused, with the earlier file named.

## [1.2.0] - 2026-11-22

The first "every store" release. A store the app has no reader for can now be read by matching its columns, and the Desk says which store's next report is
ready. The readers for individual stores are still to come, each as its report arrives: Draft2Digital, Kobo, Apple Books, Lulu, Barnes & Noble Press, ACX and
IngramSpark's report of sales. The money screens are still marked early.

### Added
- **Reports due on the Desk.** Each store you have imported sales reports from, whose next report is ready to download, is listed with the month, how long it has been ready and a link to
  import it. A month's report is there once the month is over, so after September the October report is due from 1 November. The others are noted with when theirs comes. A store with
  nothing imported for over a year is taken to be one you have left, and a payments report or an undone import does not count.
- **Match your columns** (early, part of 1.2). For a store the app has no reader for, choose its report on the Money screen (a CSV or an Excel file), say which store it
  is from, and show the app which column is the date, the title or ISBN, the country, the copies, what you earned and the currency. It guesses first, says how a date
  and a number are written, and takes a fixed currency for a file with none. It then shows what it would do, every row accounted for, before anything is saved:
  a line with no title (a total, a note) is set aside and named, a cell it cannot read stops everything and names the row, rows already in the library count as repeats,
  and the whole batch can be undone. The money is an estimate, and the file has no total of its own, so it says to compare the total with the store's.
- **A report with no dates, a file saved as UTF-16, and Google Play Books' Sales Summary report.** When a report has no date column, say which month it covers and every row is put in it. A file saved as
  UTF-16, with or without a byte order mark, is read, and so is one with tabs. Google Play Books' Sales Summary report is recognized by its exact headings, and since it holds no date and no currency,
  both are asked for and never assumed. A sheet with no rows under its headings, such as IngramSpark's list of invoices (bills, not sales), is refused in words.
- **Kept layouts**, by their headings (database step 10). The next report from that store with the same headings is recognized, even with the columns in another order, and one
  whose columns have been renamed is told which are gone and which are new, never read by guessing past them. They are in the export.

### Security
- **Electron 45.4.1 and electron-builder 26.18.1**, the newest patch of each. `npm audit` finds nothing in what ships in the app. It still lists 6 moderate
  problems in the build tools (a slow-pattern problem in `minimatch`, which only matters if someone hands the build a hostile pattern); the fix `npm audit fix --force`
  offers is to go back to electron-builder 25, which has 16 problems including a critical one, so it is not used. They go when electron-builder updates `minimatch`.

## [1.1.0] - 2026-11-22

The first money release. It brings the calculator and a round of security work. The money screens are still marked early: the sales-report
reader is Amazon KDP only, and nothing here has yet been checked against real reports from every store.

### Added
- **The royalty and pricing calculator** (early, part of 1.1), with its own screen in the menu. From dated rate cards it works out what a price earns per copy
  (KDP paperback at 60% or 50% less the printing cost, KDP ebook at 70% less the delivery cost or 35%, Barnes & Noble Press, ACX), the price that earns what you
  want (rounded up so it never falls a cent short), and where a rate changes, so a price a cent under a line says what stepping over it would earn.
  Each card says where it came from and whether it was read on the store's own page. Your own cards live in your library and win over the shipped ones, an
  update never touches them, and they are in the export. Everything is exact whole-cent maths, rounded once at the end. The database goes to step 9 for them.
  The screen shows every store that has a card side by side for the format you choose, marks the best, says when a copy would lose money, points out a
  price just under a line, works backwards from what you want to earn, and shows the rates behind the numbers with where each came from. A rate that was
  not read on the store's own page says so, in full. You can make a rate card of your own there (a contract's rate), starting from one the app ships, and change
  or remove it later. It is marked early, and has not yet been checked against the stores' own calculators for real books.
- **A price check in Clashes: a price just under a royalty line.** A paperback at $9.98 on Amazon.com, where KDP's rate goes from 50% to 60% at $9.99, is
  pointed out with what stepping over the line earns on each copy (about $1.00 there). It reads the rate cards, including cards of your own, looks at the price in
  force today, and compares only rates that take off the same things, so it needs no printing cost. It is a check, not a fault, and can be dismissed with a reason.

### Changed
- **The app no longer carries the project's own docs, tests and scripts.** Version 1.0.0 shipped the whole project folder inside the app (its
  docs, tests, scripts and notes, about 4 MB more than needed). A built app now holds only its source, its dependencies, its package file and its
  two license files, and a test, the built app's own self-test and the pipeline check that it stays that way. Nothing private was ever in a
  published build, which is made from a clean copy of the repository, but a build made on a computer that has private files in the folder
  would have taken them along, and now cannot.

### Added
- **Look for new versions by itself** in Preferences, under Updates. It is on, as before, and when it is off the app contacts no one: it never asks
  GitHub about a new version unless you choose Help, then Check for Updates. The design notes already said this could be turned off, and now it can.

### Fixed
- **The wording about privacy says what is true.** The app said "nothing is sent anywhere" and "a backup is safe in OneDrive or Dropbox". The
  first left out that it asks GitHub about new versions (nothing from your library goes with the question), and the second was too much: a backup holds the
  library and the key that opens it, and with no password set that key is the same wrapper in every copy of the app, so a backup is only as
  private as the folder it is kept in. The welcome page, the Help Center, Preferences, the README, SECURITY.md and the design notes now say so.

### Security
- **Files from outside are treated as hostile.** A review of how the app reads a sales report, a spreadsheet of books and a backup found and fixed:
  a number cell that started with a minus could still be run as a formula when exported to a spreadsheet; a cell of tens of thousands of spaces made
  the book import take half a minute; a sales report that declared an entity was read before it was refused; and a backup was trusted because it
  opened, when anyone can make one that opens. A backup is now read only if it is the way this app writes one (not compressed, sizes that add up),
  is a library of this app at a step it knows, and holds exactly the tables and indexes that step makes. One with a trigger, a view or a table of its
  own is refused before anything is replaced. Tests make each of these files and watch them be refused.
- **The built app can't be turned into something else.** The switches that let `ELECTRON_RUN_AS_NODE`, `NODE_OPTIONS` or the `--inspect` flags make
  an app run other code are turned off when it is built, and it loads its code only from its own archive. The pipeline reads the switches of each built
  app, installing the project is tested to run no program of its own, and every dependency is tested to be the exact file its lock names, from the
  public registry. A new pipeline job checks the dependencies for known problems and signatures on every change.
- **The window's locks are tested.** Only the top page of the app's own window may ask the main process for anything, every permission a page could ask
  for is refused, every page the app makes is stopped from navigating or opening a window, the page policy forbids a changed base address and any form
  sending, and a test fails if one of these is loosened, if a call is added that does not check where it came from, or if anything builds the page
  from text. Invisible and direction-changing characters in the project's files are also refused by a test.
- **The build pipeline can only do what it needs.** Every outside action is pinned to the exact commit it was checked at, the jobs that build
  can only read, a checkout no longer leaves the job's token where an installed dependency could read it, and only the last job, which
  publishes the release, may write.
- **Nothing in the environment can change where an installed app looks for updates.** It always asks this project's GitHub Releases. A
  variable left over from another app could have named a local server, and is removed. The other test hooks that are read from the environment
  are ignored by an installed copy.
- **The window of every build is opened and checked before anything is published**, on Windows, Mac and Linux, so a build that opens blank
  cannot go out.

## [1.0.0] - 2026-11-22

The catalog. Version 1.0 is the catalog and everything needed to run it on a computer every day. The owner decided, after trying the first test
build (`1.0.0-alpha.0`), that the app leaves alpha when the catalog is solid and doesn't wait for the money, which is 1.1.

### Added
- **Books and series**, under any number of pen names and publisher names.
- **Editions**: ebook, paperback, hardcover, large print and audiobook, each with its own details and release date.
- **ISBNs** with their check digits verified, who issued each one, and which edition uses it. Each number is in the register once.
- **Audiobook recordings**: human, synthesized or cloned voice, who read it, an exclusive deal and when it ends, and which
  recordings are waiting to be replaced.
- **Store listings**: an edition on a store, directly or through a distributor, with its status and dated prices in each
  marketplace. Nine stores come built in, and you can add your own.
- **The store grid**: one page per book, editions down the side and stores across the top, so a gap shows at a glance.
- **The audiobook tracker**: every audiobook on every store, with the live recording, its voice, its rights and what is
  waiting to be replaced.
- **Go to and short menus**: Ctrl+K finds a screen or a book from a few letters, and starting with > runs any command from the menus by
  name, each with where it is and its shortcut. The menus are File, Edit, View and Help, with the screens and the themes in submenus, and
  Help is in the suite's order: Help Center (F1), Tutorial, Check for Updates…, About. The View menu has every theme, Follow System, Glass
  and colour-safe colours, and changing one there changes Preferences if it is open.
- **An icon toolbar** across the top: Go to, New Book, Bring in books, the **theme button**, Preferences and Help Center. Each button has a name
  that shows when you hover and is read out by a screen reader, and a shortcut where there is one. The theme button is the moon, on every
  screen: it changes the theme (Follow System or any of the fifteen), Glass and colour-safe colours at once, and Escape closes it.
- **Accessibility, checked by tests**: every screen and window is checked by a program for names a screen reader can say, labels, headings,
  repeated ids and controls big enough to press; the keyboard order is walked (the skip link, the toolbar, the sidebar, then the page) and a
  window keeps the focus inside it; the ring around what has the focus and the border of a field are measured in every theme; Windows high
  contrast is turned on and checked; and the colour-safe colours are simulated with colour blindness. Fixed along the way: the skip link no
  longer jumps to the Desk, the first screen no longer takes the focus, a window over another window has its own name, and a field's border
  is stronger so you can see where to type.
- **Customize Theme**: your own accent, panel and background colours, from swatches or any colour, on every theme but High Contrast. The
  words on a colour change only as much as it takes to stay readable, so no choice can leave something unreadable, and a test checks that
  over hundreds of colours in every theme. Glass stays solid while your own panel or background colour is in use.
- **The About window, in full**: the icon, the name and version (marked portable if it is), four links with a line saying where each goes
  (Website, What's new in this version, Report a problem or suggest a feature, Source code), a line of Electron, Chromium, Node and
  computer versions with a **Copy details** button for bug reports, where your library is kept, and links to the License and the
  open-source notices. The copied details say nothing about you or your library.
- **People and credits**: editors, proofreaders, cover artists, illustrators, narrators, translators and formatters, credited on each
  edition. A person is kept once and can be credited on many editions, and in two roles on one. For each store you can write down which
  credits it shows. Nothing is checked until you have.
- **Clash checks**: ten kinds of real problem, such as an ebook in an exclusive program that is also on sale elsewhere, a free store ISBN
  used at another store, or an editor credited on one store and left off another. Each can be dismissed with a reason, and brought back.
- **The release calendar**, and **the Desk**, a home screen that shows the next release and what is in its way.
- **An encrypted library** in the app's own folder, with a numbered, forward-only set of upgrades and a backup copy made
  before each one.
- Installers for Windows (installer and portable), macOS (Apple silicon and Intel) and Linux (AppImage and `.deb`), built
  by CI, each checked by installing it and running a self-test.

- **Preferences** (`Ctrl+,`, or `Cmd+,` on a Mac): the suite's fifteen themes, Glass, colour-safe colours (blue, orange and purple instead of
  green, amber and red), a choice of fonts with Inter and Atkinson Hyperlegible carried with the app, and text size. Everything
  changes as it's picked and is remembered. Every theme's text is checked for contrast, on the page, the cards and the panel.
- A real menu bar: File, Edit, View and Window, with no Reload to throw away what is half typed.

- **A Help menu and Help Center** (`F1`): thirteen short guides, searchable, with answers to common questions, a list of keyboard shortcuts,
  **Report a Problem**, **Check for Updates** and **About** (which also says where your library is kept).
- **A tour of a made-up catalog.** It opens a separate sample library with a short series, a few problems to find and something coming up,
  and walks through the Desk, books, store grid, clashes, audiobooks, calendar and ISBNs. Leaving it throws it away, so it can't touch your own books.
- **The app updates itself, test builds included.** On Windows and the Linux AppImage, a newer test build downloads in the background and asks to
  restart. On a Mac and with the `.deb`, it tells you and opens the download page. Pre-releases are looked at while the app is before 1.0.0.

- **An icon of its own**: a round amber badge with a ledger on it, in a different shape and colour family from the other Recon Towers
  apps. The PNG and the Windows icon file are made from one SVG by `npm run icons`.

- **Make a series, a pen name or a publisher name right where you pick one.** The Series, Pen name and Publisher name boxes end with a
  **New…** choice. A new series made beside a new pen name is filed under it, and a save that fails never makes the same name twice.
- **Empty screens say what to do and have the button for it.** The Desk, Books, Calendar, Audiobooks and ISBNs each explain what they
  are for, and offer to add a book, date a release, add an audiobook or take a tour of a made-up catalog.

- **Bring in your books from a CSV file**, such as a Notion export. Show the app which column is which (it guesses first), see every
  book it would make and every row it would skip and why, say what any word it doesn't know means, and bring them in in one step.
  Series, formats, statuses, dates written out or as 3/1/2025, and an Amazon link (kept as a KDP listing's code, or in the notes) are understood.
  A title already in your library is skipped, so the same file twice adds nothing, and **Books you brought in** has an Undo.
- The first tests that drive the real app through its window, run in CI on Linux.

- **The installed-list file.** An installed copy leaves `installed/rt-author-desk.json` where the other Recon Towers apps look, with the app's
  id, name, **version** and the path to start it. It is written each time the app starts, so an update changes the version, and the Windows installer writes
  it too and takes it away on uninstall.

- **Backups.** In Preferences, choose a folder and how often. A backup is one file with your whole library and its key in it (so it is only as private as the
  folder it is kept in). One is only made when something has changed, the oldest go past the number you keep, and **Back up now** makes one
  whenever you like. **Restore from a backup…** checks the file first, says what is in it, and keeps your current library to one side instead of deleting it.
- **The Trash.** Removing a book, an edition or a listing moves it to the Trash for 30 days, and bringing it back returns it exactly as it was (the same
  records, ids and dates), with its prices, recordings and ISBNs. This also fixes recordings being left behind when an edition was removed.
- **Export everything** (`Ctrl+E`): your whole library as one JSON file, a spreadsheet (CSV) for each kind of thing with names filled in beside the ids and amounts
  as decimals, and each original report as it was imported, in a new folder. The library's key is never written.

### Early, for 1.1 (the money)
These are in this version, marked "early" in the menu, and nothing in the catalog depends on them.
- **A reader for Amazon KDP orders and payments reports**, used in tests with made-up files.
- **Sales reports go into the library.** Choose a KDP orders or payments report, see what it holds, and accept it as one batch.
  Rows are matched to editions by ASIN or ISBN, and anything left over is asked about once and remembered. Rows already imported
  are skipped, a whole batch can be undone, and the original file is kept encrypted inside the library.
- **Earned and paid**, side by side by currency and month. A report whose own total doesn't match its rows is shown, and stays flagged.
- **Royalties** by month, book, edition, store and marketplace, in any mix and always by currency. Estimates are kept apart from what was paid. Last month's earnings show on the Desk.
- Empty slots for the Barnes & Noble Press, ACX, Google Play Books and IngramSpark readers, which wait for a real report.

### Fixed
- Lists keep the order things were added, even when two are added in the same millisecond.
