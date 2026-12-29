'use strict';
// The Help Center's guides, as data: short, in plain words, and searchable. A guide is a list of blocks. In the text of a
// block, **bold** is bold, [words](help:guide-name) opens another guide, and [words](go:books) opens a screen of the app.
// Written for someone who has never used the app and doesn't care how it works inside.

const SCREENS = ['desk', 'books', 'audiobooks', 'calendar', 'clashes', 'isbns', 'names', 'calculator', 'accounts', 'checklist', 'profit', 'selling', 'launch', 'promotion'];

const GUIDES = [
  {
    slug: 'getting-started',
    title: 'Getting started',
    summary: 'What to do first, in five minutes.',
    keywords: 'first start begin new empty tour sample',
    blocks: [
      { type: 'p', text: 'RT Author Desk keeps the business side of your books in one place on your own computer: what you\'ve published, where it\'s sold, at what price, and what\'s wrong.' },
      { type: 'h', text: 'The quickest way in' },
      { type: 'ol', items: [
        '[Add a book](go:books). A title is enough. The rest can come later. Or [bring in a list you already have](help:bring-in-books).',
        'Open the book and add an **edition** for each format: ebook, paperback, hardcover, large print or audiobook.',
        'Put each edition on the stores that sell it. A store is a square in the **store grid**, and clicking an empty square lists the book there.',
        'Look at [Clashes](go:clashes). It finds real problems and says what to do about each.',
      ] },
      { type: 'note', text: 'Want to look around first? [Take the tour](tour:start) of a made-up catalog. Nothing in it is yours, and leaving it puts everything back.' },
      { type: 'p', text: 'Your library stays on this computer, and nothing you enter is ever sent anywhere. See [where your library is kept](help:library).' },
    ],
  },
  {
    slug: 'books-and-series',
    title: 'Books, series and names',
    summary: 'Adding a book, putting it in a series, and the pen and publisher names.',
    keywords: 'book series pen name publisher name new number status standalone',
    blocks: [
      { type: 'p', text: 'A **book** is the work itself: its title, whether it\'s in a series, the pen name it\'s under, and where it stands (planned, in progress, live, pulled or being reworked). Formats are **editions** of a book.' },
      { type: 'h', text: 'Series, pen names and publisher names' },
      { type: 'ul', items: [
        'The **Series**, **Pen name** and (on an edition) **Publisher name** boxes each end with a **New…** choice. Pick it, type the name, and it is made when you save, so nothing has to be set up first.',
        'A new series made beside a new pen name is filed under that pen name.',
        'They are all kept on [Stores and names](go:names), where you can see and rename them.',
        'A publisher name can have dates, because a name can change and old editions still show the old one.',
        'A book that is not in a series can be given one at any time: open the book, choose **Edit**, and pick or make the series and its number.',
      ] },
      { type: 'note', text: 'Two spellings of one series name, such as "The Tide Books" and "Tide Books", stop a store grouping them. Clashes points that out.' },
    ],
  },
  {
    slug: 'bring-in-books',
    title: 'Bring in your books from a file',
    summary: 'Use a spreadsheet, or a Notion export, instead of typing every book.',
    keywords: 'import csv notion spreadsheet excel file columns match undo export bring in list',
    blocks: [
      { type: 'p', text: 'If you already keep a list of your books, in a spreadsheet or in Notion, you can bring it in as a **CSV file**. In Notion, open the table, choose **Export**, and pick **CSV**. In a spreadsheet, choose **Save as** and pick CSV.' },
      { type: 'ol', items: [
        'Choose **Bring in books from a file…** on the [Books](go:books) page, or **Bring In Books from a File…** in the File menu.',
        '**Match your columns.** The app guesses which column is the title, the series, the status, the formats, the release date, the Amazon link and the notes. Correct anything it got wrong. Only the title is needed.',
        '**Check what it found.** You see every book it would make, and which rows it will skip and why. A word it doesn\'t know, such as a status of "Parked", is listed so you can say what it means.',
        '**Bring them in.** It all happens in one step, or not at all.',
      ] },
      { type: 'h', text: 'What it does with each column' },
      { type: 'ul', items: [
        '**Series.** A series that already exists is used, and a new one is made. Notion\'s page addresses are removed from the name.',
        '**Formats.** "Ebook, Paperback, Audiobook" makes an edition of each. Words like Kindle, Print and Audio are understood.',
        '**Release date.** Dates written out (March 1, 2025) or as 2025-03-01 just work. For 3/1/2025 you say whether the month or the day comes first. A range uses its first day.',
        '**Amazon link.** The link\'s code is kept on a KDP listing for the ebook, or the link is kept in the notes. It is never guessed which edition a link belongs to.',
      ] },
      { type: 'note', text: 'A book whose title is already in your library is skipped, so importing the same file twice adds nothing. **Books you brought in** on the Books page has an **Undo**, which takes the whole import back and leaves anything you\'ve added to since.' },
    ],
  },
  {
    slug: 'bring-in-sales',
    title: 'Bring in sales from a file',
    summary: 'Use the export from a card reader or your own website instead of typing each sale.',
    keywords: 'import csv sales square paypal shopify stripe export file columns signing website direct undo',
    blocks: [
      { type: 'p', text: 'If a card reader or your own website can give you a list of what you sold as a **CSV file**, you can bring it in. Sales through a store such as KDP are not this: bring those in as reports on the Money page.' },
      { type: 'ol', items: [
        'Choose **Bring in sales from a file…** on the [Direct sales](go:selling) page, or **Bring In Sales from a File…** in the File menu.',
        '**Match your columns.** The date, the money taken, and either a product name or an ISBN are needed. Say whether the money in a row is for the whole row or for one copy, and which currency to use where the file says none.',
        '**Say what each product is.** An ISBN in your register is matched by itself, and so is a title with its format, such as "My Book (Paperback)". For anything else, choose the book and edition, or leave it out.',
        '**Bring them in.** It all happens in one step, or not at all.',
      ] },
      { type: 'h', text: 'Nothing is counted twice' },
      { type: 'p', text: 'A sale already in your list is left out: the same order number and edition, or, where there is no order number, the same day, edition, number of copies and money. So you can bring in a newer export that repeats older sales.' },
      { type: 'note', text: 'Refunds, returns and free copies are left out, with the reason shown. **Sales you brought in** on the Direct sales page has an **Undo**, which takes the import back and leaves any sale you have changed since.' },
    ],
  },
  {
    slug: 'editions-and-isbns',
    title: 'Editions and ISBNs',
    summary: 'One format of a book, and the numbers that identify it.',
    keywords: 'edition ebook paperback hardcover large print audiobook isbn check digit register cover files release date',
    blocks: [
      { type: 'p', text: 'An **edition** is one format of a book: ebook, paperback, hardcover, large print or audiobook. Each has its own release date, page count, trim size, and whether the cover and the final files are ready.' },
      { type: 'h', text: 'ISBNs' },
      { type: 'ul', items: [
        'The [ISBNs](go:isbns) page is a register of every number you own or were given, and which edition uses each one.',
        'The check digit is verified when you add one. A number that fails the check is refused, with the reason, unless you say you want it anyway.',
        'A ten-digit ISBN is turned into the thirteen-digit one. Each number can be in the register once.',
        'A store\'s **free** ISBN can only be used with the store that gave it. If it turns up on another store, Clashes says so.',
        'Many stores don\'t need an ISBN for an ebook, so an ebook can have none.',
      ] },
    ],
  },
  {
    slug: 'listings-and-prices',
    title: 'Listing a book on a store',
    summary: 'Which edition is sold where, by what route, and at what price.',
    keywords: 'listing store price marketplace route distributor direct status live pre-order planned pulled program exclusive select asin',
    blocks: [
      { type: 'p', text: 'A **listing** is one edition on one store. It holds the store\'s own ID for it (such as an ASIN), a link, its status (planned, pre-order, live or pulled), and the publisher name the store shows.' },
      { type: 'h', text: 'The route' },
      { type: 'p', text: 'An edition can reach a store **directly** or **through a distributor**, and the same edition can be on one store both ways. The route matters because reports come from the account that pays you.' },
      { type: 'h', text: 'Prices' },
      { type: 'ul', items: [
        'A price belongs to a **marketplace** (such as US or UK) and starts on a date. A new date adds to the history, and the same date corrects that day.',
        'Money is always kept as a whole number of the smallest unit with its currency, never as a decimal that can drift.',
      ] },
      { type: 'h', text: 'Exclusive programs' },
      { type: 'p', text: 'If a listing is in an exclusive program (for example an ebook that can only be sold on one store for a term), mark it, with its dates. If the same edition is on sale elsewhere, [Clashes](help:clashes) tells you.' },
    ],
  },
  {
    slug: 'credits',
    title: 'People and credits',
    summary: 'Crediting an editor, an artist or a narrator, and what each store shows.',
    keywords: 'credit credits contributor editor narrator cover artist illustrator proofreader translator formatter person people shown store',
    blocks: [
      { type: 'p', text: 'The people who worked on an edition are **credited** on it, each in a role: editor, proofreader, cover artist, illustrator, narrator, translator, formatter or other. A person is kept once, on [Stores and names](go:names), and can be credited on any number of editions.' },
      { type: 'h', text: 'Crediting someone' },
      { type: 'ol', items: [
        'Open the book and find the edition.',
        'Under **Credits**, choose **Credit someone**. Pick the person, or choose **New person…** and type their name, then pick what they did.',
        'The same person can be credited in two roles on one edition, such as editor and proofreader, one credit at a time.',
      ] },
      { type: 'h', text: 'What each store shows' },
      { type: 'p', text: 'A store may leave someone off. In the store grid, click the edition\'s square on that store and choose **Write down what it shows**. Open the store\'s page, and tick the credits it shows. Nothing is ticked for you, because the point is to find what is missing.' },
      { type: 'note', text: 'A store that has not been written down is never checked. Once it has, [Clashes](help:clashes) says when someone credited on the edition is missing from it, and which stores do show them.' },
      { type: 'p', text: 'A person who is still credited cannot be removed. Remove their credits first. Taking a credit off an edition also takes it off every store\'s list.' },
    ],
  },
  {
    slug: 'store-grid',
    title: 'The store grid',
    summary: 'One page per book: editions down the side, stores across the top.',
    keywords: 'grid gap store edition price clash square table where sold',
    blocks: [
      { type: 'p', text: 'Open a book and look at **Where it is sold**. Each row is an edition and each column is a store. A square shows the status and the price, and a **gap** is a place the book isn\'t sold.' },
      { type: 'ul', items: [
        'Click an **empty square** to list that edition on that store.',
        'Click a **filled square** to change the listing, set a price, or remove it.',
        'A square with a **ring** round it and a **clash** tag has a real problem. Open the book to see what it is.',
        'Stores you\'ve switched off leave the grid, unless the book is still listed on one.',
      ] },
    ],
  },
  {
    slug: 'audiobooks',
    title: 'Audiobooks and recordings',
    summary: 'Which recording is live where, whose voice it is, and what is waiting to be replaced.',
    keywords: 'audiobook recording voice human synthesized cloned narrator acx google play exclusive rights replace royalty share permission',
    blocks: [
      { type: 'p', text: 'An audiobook edition can have more than one **recording** at once: a narrator\'s recording on one store and a store\'s auto-made one on another. Each recording is its own record, with its voice, who read it, and its rights.' },
      { type: 'ul', items: [
        '**Voice** is human, synthesized or cloned. A cloned voice counts as synthesized, and needs the person\'s permission on record.',
        'A recording tied to an **exclusive deal** names its store and the end date. Listing it somewhere else is a clash.',
        'Mark a recording **waiting to be replaced** when you plan to swap it, and say which recording replaces it once it exists.',
        'A listing says which recording is live on that store.',
      ] },
      { type: 'p', text: 'The [Audiobooks](go:audiobooks) page shows every audiobook against every store, so you can see what is live, in whose voice, under what rights, and what is waiting.' },
    ],
  },
  {
    slug: 'clashes',
    title: 'Clashes',
    summary: 'Real problems the app finds, what to do, and how to dismiss one.',
    keywords: 'clash problem fix check dismiss reason restore exclusive isbn publisher series cover date warning',
    blocks: [
      { type: 'p', text: '[Clashes](go:clashes) looks across your whole catalog for problems that are easy to miss one book at a time. Each one says what\'s wrong and what to do.' },
      { type: 'ul', items: [
        '**Fix** is a real problem, such as an ebook in an exclusive program that is also on sale elsewhere, or a free store ISBN used at another store.',
        '**Check** is worth a look but may be fine, such as a publisher name that differs between stores, an editor credited on one store and left off another, or a price just under the line where a store\'s rate goes up.',
        'You can **dismiss** one with a reason. It stays dismissed until the records it names change, and you can bring it back.',
      ] },
      { type: 'note', text: 'The number beside Clashes in the menu is the count of problems that need fixing.' },
    ],
  },
  {
    slug: 'calculator',
    title: 'The calculator',
    summary: 'What a price earns on a copy at each store, and what to charge to earn what you want.',
    keywords: 'calculator royalty price earn rate card kdp amazon barnes noble acx printing cost delivery paperback ebook audiobook estimate charge',
    blocks: [
      { type: 'p', text: 'The [Calculator](go:calculator) shows what a list price earns you on each copy at every store that has a **rate card**, side by side, and works backwards to the price that earns what you want. It is an **estimate for planning**: the store\'s own report is what counts.' },
      { type: 'h', text: 'What a price earns' },
      { type: 'ol', items: [
        'Choose the **format**, and the date if you want the rates as they were or will be.',
        'For a printed book, enter the **printing cost** of one copy. The store\'s own printing cost calculator gives it for your page count and ink. For an ebook, enter the file size in MB.',
        'Enter the list price and choose **Work it out**. Each store shows every rate it offers, what comes off, and what you earn on a copy. The best is marked.',
      ] },
      { type: 'p', text: 'A price just under a line, such as KDP\'s $9.99 for paperbacks, says what stepping over it would earn.' },
      { type: 'h', text: 'What to charge' },
      { type: 'p', text: 'Enter what you want to earn on each copy and choose **Find the price**. Each price is rounded up to the next cent, so a copy never earns a cent less than you asked.' },
      { type: 'h', text: 'Where the rates come from' },
      { type: 'p', text: 'Rates are never written into the app\'s code. Each is a dated card that says where it came from, and whether it was read on the store\'s own page. A card marked as not confirmed has not been, so check it before you rely on it.' },
      { type: 'h', text: 'Your own rates' },
      { type: 'p', text: 'A contract can pay differently from the published rate. Under **The rates behind these numbers**, choose **Add a rate card of my own**, start from one the app ships if you like, and change what is different. Your card is used in place of the app\'s for the same store, format, where and currency, and an update never touches it. You can change or remove it later, and it is in your export.' },
      { type: 'h', text: 'Quick calculator' },
      { type: 'p', text: 'For an ordinary sum, choose **Quick calculator**: it is on the Calculator, Money and Royalties screens and where you set a price. It opens **RT Calculator** if that is on this computer. If it is not, the app asks once whether to open its download page or to use the calculator your computer already has, and remembers. **Choose a different calculator**, on the Calculator screen, asks again.' },
      { type: 'note', text: 'The Calculator is marked early in the menu, because it has not yet been checked against the stores\' own calculators for a set of real books.' },
    ],
  },
  {
    slug: 'match-columns',
    title: 'A report from any store',
    summary: 'Match your columns: read a report from a store the app has no reader for.',
    keywords: 'match columns report csv excel xlsx store import sales royalties kobo draft2digital apple layout remember map',
    blocks: [
      { type: 'p', text: 'The app reads Amazon KDP\'s reports, and the sales reports from [Barnes & Noble Press](help:bn-press-report) and [Lulu](help:lulu-report), by itself. For any other store, choose **Match your columns…** on the Money screen, pick the report (a CSV or an Excel file), and show the app which column is which.' },
      { type: 'ol', items: [
        'Say which **store** the report is from, and which sheet if the file has several. If the headings are not on the first line, say which row they are on.',
        'The app guesses the columns. Check each one: the **date**, the **title** or ISBN, the **country**, the **copies sold**, **what you earned** and the **currency**. If the file has no currency column, say which currency the whole file is in.',
        'Say how a date such as 03/04/2026 is written, and how numbers are (1,234.56 or 1.234,56). If the report has no date column, say which month it covers, and if it has no currency, which currency the whole file is in. Google Play Books\' Sales Summary report is recognized by its headings and asks for exactly those two.',
        'Choose **See what this does**. Every row is accounted for. A line with no title, such as a total, is left out and named. A cell the app cannot read stops everything and says which row, so nothing is half imported.',
        'Choose **Import**. Tick **Keep these columns** and the next report from that store with the same headings is read the same way.',
      ] },
      { type: 'p', text: 'If a store renames a column, the app says which one has gone and asks you to match again. It never reads past a change by guessing.' },
      { type: 'note', text: 'A report read this way has no total of its own to check against, so compare the total shown with the store\'s own figure. The money is an estimate until a payment report says otherwise. A reader built from a real report is better when there is one.' },
    ],
  },
  {
    slug: 'bn-press-report',
    title: 'Barnes & Noble Press\'s sales report',
    summary: 'Importing it, its two currencies, and the sum the app checks on every row.',
    keywords: 'barnes noble press nook bn sales report excel xlsx royalty currency print cost returns import bn id',
    blocks: [
      { type: 'note', text: 'New in 1.2.1. This reader was **built from the list of columns on Barnes & Noble Press\'s help page, and is still to be confirmed on a real file**. Compare the total it shows with B&N\'s own figure. If it says a column is missing, nothing is imported, and [Match your columns](help:match-columns) can read the file in the meantime.' },
      { type: 'h', text: 'Getting the file' },
      { type: 'p', text: 'In B&N Press, open **Sales**, pick any date range, and choose **Export Excel Sheet**. A range you choose yourself can cover at most 6 months. Then choose **Import a report** on the Money screen. A printed book\'s sale appears when it ships, and an ebook\'s when it is downloaded.' },
      { type: 'h', text: 'Two currencies' },
      { type: 'ul', items: [
        'A copy can be sold in one currency while you are paid in another. **Your royalty is counted in the currency B&N pays you in.** The list price is kept in the currency the copy was sold in, which is what the app takes the List Price column to be.',
        'The report doesn\'t say which currency the **print cost** is in, so it is only kept when both currencies are the same. It is always in the original file.',
      ] },
      { type: 'h', text: 'The sum it checks' },
      { type: 'p', text: 'On every row, **Net Units Sold** times **Unit Royalty** should be **Total Royalty**. A row that disagrees is named with both figures. Nothing is changed to make it agree. You can only import such a report by ticking that you know, and the import stays flagged.' },
      { type: 'h', text: 'Downloading the same days again' },
      { type: 'p', text: 'There is one row for each book, day and list price. If a later download shows **more copies** sold or returned on a row, the one you have is **updated**, not added again. If a file shows other figures that are not more copies, such as an older download, your row is kept and both figures are shown. To undo an import whose rows a later one updated, undo the later one first.' },
      { type: 'h', text: 'Earned, not paid' },
      { type: 'p', text: 'This report says what you earned, not what has been paid. B&N\'s payments report is not read yet, so on the Money screen these earnings show as **not paid yet** even after B&N has paid you. The pre-order report is not read either.' },
      { type: 'p', text: 'A book is matched by its **BN ID or ISBN**, and an ebook also by its **eBook ISBN**. The app asks once about any it doesn\'t know. Months you already read with Match your columns are not taken again, because they could count twice. Undo that import first.' },
    ],
  },
  {
    slug: 'lulu-report',
    title: 'Lulu\'s sales report',
    summary: 'Importing it, which payee is you, and what is paid against what is only estimated.',
    keywords: 'lulu sales report csv payee paid converted revenue refund self purchase royalty import product id',
    blocks: [
      { type: 'note', text: 'New in 1.2.1. This reader was **built from Lulu\'s own description of its report, and is still to be confirmed on a real file**. Compare the total it shows with Lulu\'s own figure. If it says a column is missing, nothing is imported, and [Match your columns](help:match-columns) can read the file in the meantime.' },
      { type: 'h', text: 'Getting the file' },
      { type: 'p', text: 'On Lulu, open **My Projects**, then **Sales & Payments**, pick the payee, and choose **Generate and Download CSV of this list**. Then choose **Import a report** on the Money screen.' },
      { type: 'h', text: 'Two questions it may ask' },
      { type: 'ul', items: [
        '**Which payee is you?** A sale with more than one payee is in the report once for each, so adding every line would count it more than once. Only your lines are saved, and the others are named as left out. Once your lines are in, the same name is chosen next time.',
        '**Month first or day first?** This is only asked when no date in the file settles it.',
      ] },
      { type: 'h', text: 'Earned, paid and estimated' },
      { type: 'ul', items: [
        '**Earned** is Lulu\'s Payee Revenue: your share of the whole line, in the currency of the sale.',
        'A line Lulu marks as **paid** counts as paid on the Money screen.',
        'Lulu also converts each line into the currency it pays you in. For a paid line that is what it says it paid. Until then it is **an estimate** that moves with exchange rates, and the two are never added together.',
        'A **refund** is taken off. Your **own purchases** are kept and marked, and counted with the rest. A line Lulu calls other revenue rather than a royalty is marked so. Both marks are in your export.',
      ] },
      { type: 'h', text: 'Importing a newer download' },
      { type: 'p', text: 'A later download holds the same sales again. Nothing is counted twice. A sale that has since been paid is **updated**, and a paid one is never made unpaid by an older file. If a sale is here with a different amount and the file does not newly mark it paid, it is set aside and both figures are shown. To undo an import whose sales a later one updated, undo the later one first.' },
      { type: 'h', text: 'Matching your books' },
      { type: 'p', text: 'Lulu\'s sales report has no ISBN, only its own **Product ID**. The app asks once which edition each one is. Or put the Product ID on the book\'s Lulu [listing](help:listings-and-prices) as the store\'s ID.' },
      { type: 'note', text: 'If you already read some months of Lulu with Match your columns, the app will not take the same months again, because it could count them twice. Undo that import first. A book you also publish straight to a shop that Lulu sells through can appear in both reports, so check that a sale is not counted from each.' },
    ],
  },
  {
    slug: 'trash-and-backups',
    title: 'The Trash, backups and export',
    summary: 'Getting back what you removed, keeping a copy, and taking everything out.',
    keywords: 'trash delete remove undo restore bring back backup backups copy folder onedrive dropbox restore lost recover export csv json spreadsheet excel get out all',
    blocks: [
      { type: 'h', text: 'The Trash' },
      { type: 'ul', items: [
        'Removing a book, an edition, a listing or an account moves it to the **Trash**, where it waits for **30 days**. After that it is removed for good.',
        'An edition takes its listings, prices and recordings with it, and the ISBNs it held go back in your register. Bringing the edition back returns all of it, exactly as it was.',
        'Open **Trash** in the menu on the left. Something can\'t come back before what it belongs to: an edition needs its book, and the Trash says so if its book is in there too.',
      ] },
      { type: 'h', text: 'Backups' },
      { type: 'ol', items: [
        'Open **Preferences** (Ctrl+,) and choose **Backups** in the list down the left.',
        'Choose a folder that only you can reach. One that OneDrive or Dropbox keeps is a good choice, because the copy then lives on another computer too. A backup is not secret: anyone who has the file can open it with this app.',
        'Choose how often. A backup is only made when something has changed, and the oldest ones are removed past the number you keep.',
        '**Back up now** makes one whenever you like.',
      ] },
      { type: 'h', text: 'Getting it all out' },
      { type: 'p', text: 'Choose **Export Everything…** in the File menu (Ctrl+E), or in Preferences. It makes a new folder inside the one you pick, with your whole library as one **JSON** file, a **spreadsheet (CSV)** for each kind of thing with names filled in beside the ids, and each sales report you imported as it was. Nothing secret is in it, but it holds your catalog in the open, so keep it somewhere private.' },
      { type: 'p', text: 'A backup holds your whole library and the key that opens it. To go back to one, choose **Restore from a backup…**. It tells you what is in it, and when you confirm, your library is replaced and the app starts again. The library you had is not deleted: it is kept in a folder beside it, so a restore can be undone by hand.' },
    ],
  },
  {
    slug: 'desk-and-calendar',
    title: 'The Desk and the calendar',
    summary: 'What needs you today, and every dated release.',
    keywords: 'desk home calendar release date next blocking soon',
    blocks: [
      { type: 'p', text: 'The [Desk](go:desk) answers one question: what needs you today? It shows the next release and what is in its way, what is coming in the next 30 days, and the problems and checks from Clashes.' },
      { type: 'p', text: 'The [Calendar](go:calendar) lists every dated release, soonest first. A release can be dated on an edition, or on a store listing, because a book can reach a store later than its release.' },
    ],
  },
  {
    slug: 'look',
    title: 'Themes, fonts and colours',
    summary: 'Change how the app looks in Preferences.',
    keywords: 'theme dark light paper night glass metallic crystal neon matte retro holographic carbon solid look colour color safe blind font text size preferences appearance contrast evergreen aero',
    blocks: [
      { type: 'p', text: 'The **theme button** (the moon, at the right of the toolbar) is on every screen. It changes the theme, the look and colour-safe colours without opening anything else. For everything else, open **Preferences** from the File menu or the toolbar, or press **Ctrl+,** (**Cmd+,** on a Mac). Preferences is a window with its sections listed down the left (**Appearance**, **Backups**, **Updates** and **App Link**), and the window is as tall as the section you are looking at. Press **Escape**, click outside it, or choose **Done** to close it. Everything changes the moment you pick it, so there is nothing to apply. The View menu has the same choices.' },
      { type: 'ul', items: [
        '**Light, dark or auto.** **Auto** follows this computer\'s own light and dark setting. **Light** and **Dark** stay as you set them.',
        '**Colour.** Fourteen colours, the same as in the other Recon Towers apps, each with a light and a dark version. Choosing a colour keeps your light, dark or auto.',
        '**Look.** A finish on top of the theme: **Solid** is plain, **Metallic** is brushed metal on the bars, the sidebar and the windows that open over the page, **Glass** is frosted panels over colour, and **Crystal** is cut and bright, with facets of light over a cast of the theme\'s own colour. **Neon Glow**, **Matte**, **Retro CRT**, **Holographic** and **Carbon** are five more. High Contrast stays solid. Buttons take a colour that stands apart from the theme\'s own, so they are easy to find in every theme and look. Glass also stays solid while you use your own panel or background colour, because frosted colour could make the words hard to read.',
        '**Customize Theme** (in the View menu, the theme button and Preferences). Choose your own **accent**, **panel** and **background** colours from the swatches, or any colour you like. They go on every theme except High Contrast, which keeps its own colours. The words on a colour change only as much as it takes to stay readable, so no choice can leave something you cannot read. **Back to the theme\'s own** takes them all off.',
        '**Colour-safe colours.** Blue, orange and purple instead of green, amber and red, so good news, checks and problems stay apart with colour blindness. Each one also says what it means in words.',
        '**Font and text size.** Atkinson Hyperlegible is made to be easier to read.',
      ] },
      { type: 'note', text: 'If you used Evergreen before, you now have **Evergreen Soft**, which is the same one. The new **Evergreen** is a deeper green. If you used **Aero**, Glass was turned on so it still looks see-through, and you can turn it off.' },
    ],
  },
  {
    slug: 'app-link',
    title: 'App Link: working with the other Recon Towers apps',
    summary: 'Letting the apps find and link with each other, and what they can and can\'t see.',
    keywords: 'app link recon towers apps link story tracker markdown reader press share privacy preferences off',
    blocks: [
      { type: 'p', text: '**App Link** is how the Recon Towers apps on this computer find each other. It is **off** until you turn it on in **Preferences**, under **App Link**, and while it is off nothing in this app listens and no other app can reach it.' },
      { type: 'h', text: 'Linking' },
      { type: 'ol', items: [
        'Turn on **Let other Recon Towers apps link with this one** in Preferences.',
        'In the other app, choose to link with RT Author Desk. This app then asks **Link with that app?**',
        'Choose **Link** only if you just did that in the other app. **Not now** says no, and the other app is told only that you declined.',
      ] },
      { type: 'p', text: 'Another app\'s **Link all** can open this app and ask, but it can never answer for you: nothing is linked until you click **Link** here. You can take a link away at any time with **Remove** under **Linked apps** in Preferences.' },
      { type: 'h', text: 'What it shares' },
      { type: 'p', text: 'This app **gives nothing** over App Link. A linked app can see that RT Author Desk is installed and open. A linked **RT Press** can also send word that a book is finished (File, then Send to RT Author Desk, in Press): it waits on your Desk until you press **Accept**, choose which book it is, and then the edition gets its page count, trim size, final files and ISBN. Your books, sales, royalties, accounts and logins are never sent over App Link, linked or not, and the app does not take documents from other apps yet.' },
      { type: 'note', text: 'The apps are found while they are closed by a small file that each one leaves when it is installed. It holds the app\'s name, version and where it starts, and nothing else. It is written whether or not App Link is on, and it links nothing.' },
    ],
  },
  {
    slug: 'updates',
    title: 'Updates',
    summary: 'How the app updates itself.',
    keywords: 'update upgrade version alpha test build release check restart download',
    blocks: [
      { type: 'p', text: 'The first versions of the app were **test builds**, numbered like 1.0.0-alpha.1. Version 1.0.0 is the first full release, and a test build updates to it by itself. After that, each release updates to the next.' },
      { type: 'p', text: 'Versions up to 1.2.2 on Windows and the Linux AppImage never found an update. If you have one of those, download 1.2.3 or later and install it by hand once. Your library stays as it is.' },
      { type: 'ul', items: [
        'Choose **Help, then Check for Updates…** at any time. The app also checks by itself a few seconds after it opens, and every few hours. To stop that, turn off **Look for new versions by itself** under **Updates** in Preferences: the app then contacts no one until you choose Check for Updates.',
        'On **Windows** and the Linux **AppImage**, an update downloads in the background, and a card at the bottom of the window says when it is ready, with **Restart to update** and **Later**.',
        'On a **Mac**, and with the Linux **.deb**, the card says a newer version is available, with **Open the download page** and **Later**.',
        '**Later** puts the card away until you next start the app, or until a newer version comes. A small dot stays on the Help button, and **Help, then Restart to Update** is there while a version is ready. The card never takes the keyboard: Tab reaches its buttons, and Escape means Later.',
        'Your library is not touched by an update. Before any change to how it is stored, the app makes a backup copy first.',
      ] },
    ],
  },
  {
    slug: 'library',
    title: 'Where your library is kept',
    summary: 'It stays on this computer. What the lock keeps out, and what it does not.',
    keywords: 'library privacy encrypted encryption data stored where folder offline private backup password update updates github network internet',
    blocks: [
      { type: 'p', text: 'Everything you enter is kept in one **encrypted database** in the app\'s own folder on this computer. There is no account, no server and no sign-in, and nothing you enter is ever sent anywhere. It works with no internet.' },
      { type: 'ul', items: [
        'Without a password set, the key that opens it is kept beside it, and it is the same in every copy of the app. That keeps the file from being read in another program. It does not keep out anyone who can use your computer account, or who gets a copy of the library with its key. It is privacy from a casual look, not secrecy. A password comes in a later version.',
        'A **backup** is the library and its key in one file, so it is only as private as the place it is kept. Keep it in a folder that only you can reach.',
        'The one thing the app contacts is GitHub. About every six hours it asks whether a newer version has been released, and nothing from your library goes with the question. Turn it off under **Updates** in Preferences. **Help, then Check for Updates** still works whenever you choose.',
        '**Help, then About** shows where the library is.',
        'Removing something leaves a marker for 90 days, and every change is logged. This is so the app can one day keep two computers in step.',
      ] },
    ],
  },
  {
    slug: 'shortcuts',
    title: 'Keyboard shortcuts',
    summary: 'The shortcuts for the menu and the screens, and how to run any command by name.',
    keywords: 'keyboard shortcut keys ctrl cmd hotkey go to command palette find a command',
    blocks: [
      { type: 'ul', items: [
        '**Ctrl+K** (Cmd+K on a Mac): Go to. Type a few letters of a screen or a book, and press Enter',
        '**Ctrl+Shift+K** (Cmd+Shift+K): Find a Command, which is Go to with the > already typed',
        '**Ctrl+N** (Cmd+N): add a book',
        '**Ctrl+Shift+I** (Cmd+Shift+I): bring in books from a file',
        '**Ctrl+E** (Cmd+E): export everything',
        '**Ctrl+,** (Cmd+,): Preferences',
        '**F1**: this Help Center',
        '**Ctrl+1, Ctrl+2, Ctrl+3**: the Desk, Books and Calendar',
        '**Ctrl+Plus, Ctrl+Minus, Ctrl+0**: zoom in, zoom out, and back to the usual size',
        '**F11**: full screen',
        '**Esc**: close a window that has opened over the page',
      ] },
      { type: 'h', text: 'Any command, by name' },
      { type: 'p', text: 'Every command in the menus can also be run from **Go to**. Press Ctrl+K, type **>**, then a few letters of what you want: **>night** changes the theme, **>back up** backs up, and **>new book** opens the form. Each result says which menu it is in and what its shortcut is. Something that is on or off says which.' },
      { type: 'note', text: 'The menus are kept short on purpose. If you cannot find a command in them, it is here.' },
    ],
  },
  {
    slug: 'accounts',
    title: 'Accounts and what they cost',
    summary: 'The services your publishing uses, their yearly cost and when they renew.',
    keywords: 'account service subscription login email account number plan cost renewal renew reminder yearly monthly password vault',
    blocks: [
      { type: 'p', text: '[Accounts](go:accounts) is a list of every service your publishing uses: the stores you sell through, what you promote with, and what keeps the business running, such as a website.' },
      { type: 'h', text: 'What to write down' },
      { type: 'p', text: 'Only the name and the kind are needed. You can add what it is for, the login email, the account number, the plan, its status and priority, what it costs and how often, and the date it renews.' },
      { type: 'note', text: '**Do not put passwords or security answers here.** The locked vault for them is not built yet. This list is protected the same way as the rest of your library, so see [where your library is kept](help:library). It is also in your export and your backups.' },
      { type: 'h', text: 'What it costs a year' },
      { type: 'ul', items: [
        'The total counts the accounts **in use**. A monthly cost is counted twelve times, and something paid once is left out.',
        'Each currency has its own total. They are never added together.',
        'Accounts in use with no cost written down are counted for you, so you know the total is not the whole story.',
      ] },
      { type: 'h', text: 'Renewals' },
      { type: 'ul', items: [
        'The [Desk](go:desk) lists each account that renews in the next 30 days, and each date that has passed. A **closed** account is never listed.',
        'When it has renewed, choose **Renewed** on the Accounts screen. The app suggests the next date a month or a year on. Check it against the service.',
        'The app does not contact the service, and it cannot know whether you were charged.',
      ] },
    ],
  },
  {
    slug: 'checklist',
    title: 'The business checklist',
    summary: 'The jobs of setting up and running your publishing business, with dates, costs and what waits for what.',
    keywords: 'checklist job task setup start business publisher company tax bank register due overdue cost waiting depends template starter',
    blocks: [
      { type: 'p', text: 'The [Checklist](go:checklist) is where you keep the jobs of setting up and running your publishing business.' },
      { type: 'h', text: 'Starting it' },
      { type: 'p', text: '**Add the starter list** puts in the jobs most authors meet, with what has to come first. Change, remove and add jobs to suit you. It is a reminder, not legal or tax advice: what you must do depends on where you live.' },
      { type: 'h', text: 'Each job' },
      { type: 'ul', items: [
        'Only the job and its part of the list are needed. You can add a date it is due, what it costs, notes, and the jobs it **waits for**.',
        'A job shows what it is still waiting for. It stops waiting when those jobs are done, marked **Not needed**, or removed.',
        'Choose **Done** when it is finished, or **Reopen** to take that back.',
        'A removed job waits in the Trash for 30 days.',
      ] },
      { type: 'h', text: 'Dates and costs' },
      { type: 'ul', items: [
        'The [Desk](go:desk) lists open jobs due in the next 14 days, and ones whose date has passed.',
        'The top of the list totals what is **still to pay** and what was **paid**, one total for each currency. A job marked Not needed is left out.',
        'These totals are not added to Money or to the cost of your accounts.',
      ] },
    ],
  },
  {
    slug: 'profit',
    title: 'Costs and profit',
    summary: 'What each book earned, less what it cost, and when it paid for itself.',
    keywords: 'cost expense profit loss break even cover editing advertising receipt series split shared income page reads direct sales year',
    blocks: [
      { type: 'p', text: '[Costs and profit](go:profit), under **Profit** in the sidebar, sets what each book earned against what it cost.' },
      { type: 'h', text: 'Where the figures come from' },
      { type: 'ul', items: [
        '**Sales** come from the reports you bring in on the Money screen. They are the stores\u2019 estimates.',
        '**Money received** is for what those reports do not show, such as page reads or sales at a table. Do not add money a report already has, or it is counted twice.',
        '**Costs** are what you type in, with the date you paid. The cost written on an account or a checklist job is not counted: add it here when you pay it.',
      ] },
      { type: 'h', text: 'A cost for more than one book' },
      { type: 'p', text: 'A cost can be for one book, a series or the whole business. For a series or the business you choose: **keep them apart**, **split equally** between the books, or **split by what each book earned**. The total for the business is the same whichever you choose.' },
      { type: 'h', text: 'A year for your accountant' },
      { type: 'p', text: 'Choose a year, then **Save the summary**: money in and out by category and month, as a spreadsheet file. It gives no tax advice.' },
      { type: 'h', text: 'Broke even' },
      { type: 'p', text: 'With all years shown, this is the month since which a book has earned at least what it cost. It is empty while the book still has not.' },
      { type: 'h', text: 'Receipts' },
      { type: 'p', text: '**Attach receipt** notes where the file is. The file stays where it is and is not copied into your library or its backups, so keep it safe yourself.' },
      { type: 'note', text: 'Currencies are never added together or converted. This is not tax advice.' },
    ],
  },
  {
    slug: 'launch',
    title: 'Launch plans and listing kits',
    summary: 'Tasks worked back from a release date, and one set of text for every store.',
    keywords: 'launch release date plan tasks cover proof pre-order blocking spacing listing kit description keywords categories copy limits checklist',
    blocks: [
      { type: 'p', text: '[Launch](go:launch) keeps a dated plan for each book you are bringing out, and a listing kit for each book.' },
      { type: 'h', text: 'A launch plan' },
      { type: 'ul', items: [
        '**Plan a launch**: choose the book and its release date. The plan starts from your own template, or a starter plan.',
        'Change the release date and every task moves with it.',
        '**Use as my template** keeps a plan for the next book.',
        '**Release spacing** warns when two books come out closer than your own rule.',
      ] },
      { type: 'p', text: 'Tasks that are late or due within a fortnight show on the Desk, covers first.' },
      { type: 'h', text: 'The listing kit' },
      { type: 'ul', items: [
        '**Write the text** once: description, keywords and categories, one to a line.',
        'Open a store to give it its own version, and use **Copy** to paste each field into the store.',
        'Each store has its limits and your own checklist, ticked for each edition.',
      ] },
      { type: 'note', text: 'Only limits a store publishes are filled in, and stores change them: check them there. The app never signs in to a store.' },
    ],
  },
  {
    slug: 'promotion',
    title: 'Campaigns, results and audience',
    summary: 'What ads cost against what your books earned, and how your audience grows.',
    keywords: 'promotion campaign ads advert advertising deal newsletter spend budget results ad report clicks audience mailing list followers downloads',
    blocks: [
      { type: 'p', text: '[Promotion](go:promotion) keeps your ads and promotions beside what your books earned over the same dates, and how your audience grows.' },
      { type: 'h', text: 'A campaign' },
      { type: 'ul', items: [
        '**Add a campaign**: its name, kind, book, dates and budget.',
        '**Add spending** as you pay, or **Bring in an ad report** (.csv or .xlsx): say which column holds the date and the amount, press **Check**, then **Bring them in**.',
        'Rows outside the campaign\'s dates are left out, and the same row is never counted twice. A whole report can be taken out again.',
        'What you spend here is counted in [Profit](go:profit). Don\'t type it there as well.',
      ] },
      { type: 'h', text: 'Reading the results' },
      { type: 'p', text: 'Royalty reports give months, so **Earned over the same dates** is everything the book made in those months, from every cause. It shows what happened at the same time, not what the campaign caused.' },
      { type: 'h', text: 'Audience' },
      { type: 'p', text: '**Add a count** of your mailing list, followers or downloads, or bring a list of them in from a file. One count of a thing is kept for each day.' },
    ],
  },
  {
    slug: 'history',
    title: 'History, and finding your place again',
    summary: 'See what changed on a book, put a change back, and see where it has been listed.',
    keywords: 'history undo change mistake put back listed listing price pulled date reopen last screen where you were notes',
    blocks: [
      { type: 'h', text: 'History of a book' },
      { type: 'p', text: 'Open a book and press **History**. Every change to the book, its editions, its listings and their prices is there, newest first, with what it was and what it became.' },
      { type: 'p', text: '**Undo** puts one change back, and is itself listed, so it can be undone too. Something you removed comes back from the **Trash** instead. Changes made before version 1.13 are listed without their old values.' },
      { type: 'h', text: 'Where it has been listed' },
      { type: 'p', text: 'Lower down the book, each store it has been on is listed with the date it was put up, each price, and when it was pulled.' },
      { type: 'h', text: 'Where you left off' },
      { type: 'p', text: 'The app opens on the screen you were on when you closed it, and the list of books is filtered as you left it.' },
    ],
  },
  {
    slug: 'find',
    title: 'Find things and arrange lists',
    summary: 'Search everything, save views of your books, and set lists out your way.',
    keywords: 'find search everything isbn store pen name saved view filter sort column arrange drag right-click menu',
    blocks: [
      { type: 'h', text: 'Find anything' },
      { type: 'p', text: 'Press **Ctrl+K** (**Command+K** on a Mac) and type: books, editions, ISBNs, stores, accounts, people and notes are listed under what they are.' },
      { type: 'h', text: 'Saved views' },
      { type: 'p', text: 'On [Books](go:books), press **Show only some books**, choose, then **Save this view**. It gets a button on Books and on the Desk.' },
      { type: 'h', text: 'Lists' },
      { type: 'ul', items: [
        'Click a column heading to sort by it, again to turn it round, and once more to put it back.',
        'Drag a heading to move its column, or use **Columns** to choose which show and in what order.',
        'Right-click a row, or press the menu key on it, for what you can do with it.',
      ] },
    ],
  },
  {
    slug: 'selling',
    title: 'Direct sales, events and copies',
    summary: 'Sales you make yourself, the events you go to, and the printed copies you hold.',
    keywords: 'direct sales signing table library fair event author copies stock inventory giveaway given away lost bought',
    blocks: [
      { type: 'p', text: '[Direct sales](go:selling) is for what the stores never see.' },
      { type: 'h', text: 'What to add' },
      { type: 'ul', items: [
        '**Add a sale** for copies you sold yourself, with the money you took in all. Choose the event if it was at one.',
        '**Add an event** with its date, place and what it cost to go.',
        '**Add copies** when you buy author copies, give some away or lose some. Sales take from the stock by themselves.',
      ] },
      { type: 'h', text: 'Where the money goes' },
      { type: 'p', text: 'Sales, copies bought and the cost of events are counted in [Costs and profit](go:profit). Do not type them there again, or they count twice.' },
      { type: 'note', text: 'What one copy cost is the average of all you have paid for that edition. A list of sales from a card reader or your own website can be brought in: see **Bring in sales from a file** in Help.' },
    ],
  },
  {
    slug: 'faq',
    title: 'Common questions',
    summary: 'Short answers.',
    keywords: 'question faq answer why how can',
    blocks: [
      { type: 'h', text: 'Does it sign in to Amazon or any other store?' },
      { type: 'p', text: 'No, never. Sales come in as report files you download yourself, so the app needs no store account and keeps working when a store changes its website.' },
      { type: 'h', text: 'Is anything sent to the internet?' },
      { type: 'p', text: 'No. The only time the app goes online is to look for a newer version of itself.' },
      { type: 'h', text: 'Do I have to fill in everything?' },
      { type: 'p', text: 'No. A title is enough to start. Fill in what you know, and the app will point out what\'s missing when it matters.' },
      { type: 'h', text: 'Can I use it with the keyboard, a screen reader or Windows high contrast?' },
      { type: 'p', text: 'Yes. Everything can be done from the keyboard: **Tab** moves along the toolbar, the sidebar and the page (the first stop is a **Skip to the page** link), **Ctrl+K** goes to anything, and **Esc** closes a window and puts you back where you were. Every button, link and field has a name a screen reader can say, and windows are named. Windows high contrast is supported. The themes all meet the WCAG AA contrast standard, **Colour-safe colours** keep good news, checks and problems apart with colour blindness, and [Preferences](help:look) has a larger text size. These are checked by tests, not by eye.' },
      { type: 'h', text: 'How do I undo a mistake?' },
      { type: 'p', text: 'Removing a book, an edition, a listing or an account moves it to the [Trash](help:trash-and-backups) for 30 days, and you can bring it back. Clashes you dismiss can be brought back. For everything else, make [backups](help:trash-and-backups).' },
      { type: 'h', text: 'Where do I report a problem or ask for something?' },
      { type: 'p', text: 'Choose **Help, then Report a Problem**. It opens the page for it in your browser.' },
    ],
  },
];

// Every word the person types must be found, in the title, the summary, the keywords or the text. A word in the title counts most.
function textOf(guide) {
  return guide.blocks.flatMap((b) => (b.items ? b.items : [b.text])).join(' ');
}

function searchGuides(query, guides = GUIDES) {
  const words = String(query ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return guides.map((g) => ({ slug: g.slug, title: g.title, summary: g.summary, score: 0 }));
  const found = [];
  for (const guide of guides) {
    const parts = { title: guide.title.toLowerCase(), summary: guide.summary.toLowerCase(), keywords: guide.keywords.toLowerCase(), text: textOf(guide).toLowerCase() };
    let score = 0;
    let all = true;
    for (const word of words) {
      const here = (parts.title.includes(word) ? 8 : 0) + (parts.keywords.includes(word) ? 4 : 0) + (parts.summary.includes(word) ? 3 : 0) + (parts.text.includes(word) ? 1 : 0);
      if (!here) { all = false; break; }
      score += here;
    }
    if (all) found.push({ slug: guide.slug, title: guide.title, summary: guide.summary, score });
  }
  return found.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
}

const helpApi = { GUIDES, SCREENS, searchGuides, textOf };
if (typeof module !== 'undefined' && module.exports) module.exports = helpApi;
else window.ADHelp = helpApi;
