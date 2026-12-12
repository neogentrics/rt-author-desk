---
title: "Design: working with the suite"
subtitle: What this app owns, and what it asks the others for
author: Recon Towers Dev Department
date: 2026-11-06
tags: [design, suite]
---

# Working with the suite

Built to [the suite's rules](https://github.com/neogentrics/rt-markdown-reader/blob/main/docs/app-suite.md) and
[App Link](https://github.com/neogentrics/rt-markdown-reader/blob/main/docs/app-link.md). One thing has one home, and the others
ask for it. App Link id: `rt-author-desk`. This app works completely on its own, and every link below only adds to it.

## What this app owns

| Thing | Who else uses it |
|---|---|
| Published editions, ISBNs, prices, store links, release dates | RT Story Tracker's catalog shows them |
| Royalties, costs, accounts, launch plans, marketing | Nobody. They stay here |

## What it asks others for

| Thing | Home | Used for |
|---|---|---|
| Word counts, draft status, what's left | RT Story Tracker | Shown on the book and the Desk, and for launch plans |
| The list of books | RT Story Tracker | Linking a book here to the same book there |
| Print files and covers made | RT Press | Recorded on the edition: page count, trim size, finished date |
| Audio masters made | RT Audio Studio | A new recording on the edition: length, narrator, voice type, finished date |
| Sending a document out | RT Markdown Reader | Launch posts and press kits, over `open_document` |

## The line with RT Story Tracker

Decided in RT Story Tracker's decision 18. Its v3.13 catalog keeps writing status and series, and shows published facts read from here.
Until this app exists, those are typed in there.

- **Book identity.** Each app keeps its own permanent IDs. A link stores the other app's ID, so either can run alone.
- **Series.** Both apps know the series. RT Story Tracker's name is shown when a book is linked, and a difference is pointed out rather than
  changed.
- **Status.** Writing status belongs to RT Story Tracker. The business status (planned, live, pulled, being reworked) belongs here. Notion's single
  Status column splits in two: *Outline* and *Drafting* are writing, and *Live* and *Pulled* are business.
- **Book details.** RT Story Tracker's book details form holds what a file needs for export, such as the ISBN on a copyright page. That reads from here
  once the apps are linked.
- **Leaving Notion.** Both apps read the same export of the Book Catalog, and each takes its own columns.

## The additions it needs

These are all in the suite page as planned, and RT Story Tracker's v3.8 builds the same list. Whichever app ships first writes the
exact shape into `app-link.md`, and the others follow it. All are additions to protocol version 1.

| Addition | Details |
|---|---|
| Installed list | `installed/rt-author-desk.json`, holding the app's id, name, **version**, the path to start it and the protocol. This app writes it from 1.0: each time it starts (so an update changes the version) and from the Windows installer, and the uninstaller takes it away |
| App Link | **Built (first part).** `src/main/app-link.js` is RT Story Tracker's code, with the requests this app doesn't need left out: it answers `hello`, `pair`, `unlink` and `status` (always idle), and `open_document` with `not_allowed`. It has no `facts` or `get_fact`. `hello` returns `accepts: []` and `kinds: []`. Off until the switch in Preferences is on; while it is off nothing listens and no file is written. A request to link is only a question, shown in this app every time, with **Not now** as the default and the Escape key, so another app's Link all can't link anything on its own. Keys are kept in the system's encrypted storage, and where there is none a link is refused. `src/main/core/link-all` is recon-core's, taken in by `scripts/core-sync.mjs` (`core.lock`, `test/core.test.cjs`); nothing here uses it yet, because the Apps panel that would is not built. **Never reachable over it:** the library, the vault, accounts and money. `test/app-link.test.cjs` lists the files App Link loads and fails if one is added |
| Started by Link all | **Built here, the way RT Audio Studio does it.** The app that is linking starts this one with `--link-all=<its own id>` (or `--link-all <id>`; Story Tracker does, from its PR 96). `src/main/link-all-flag.js` reads it: the only argument this app takes from another, and only a reason to ask. Any program can pass it, so only an id that is one of the suite's own is named (the name comes from the suite's list), and any other id, no id, or this app's own, is asked about as "another app" and agreed to nobody. With App Link off it asks once: **Turn on App Link and link with &lt;app&gt;?** with **Turn on and link** and **Not now**. Nothing listens before the click. A yes turns it on and agrees to that one app's request to link for two minutes, once, so it is one click and not two; **Not now** changes nothing. With App Link already on nothing extra is asked: the other app's request is the question. A second start of an app that is open is read the same way. Without the argument nothing is ever asked |
| Apps panel | The same in every app, with the status icon that opens it. **Not built yet** |
| Updates and compatibility | Whether two apps link depends only on their App Link version and the kinds of document they accept, never on the app's own version, so a release that doesn't touch App Link can't break a link. A newer version of another app is shown as **Update available** ("you have X, the latest is Y"), which is only a nudge. "Latest" comes from one small file on the Recon Towers site, planned at `https://recontowers.com/apps/versions.json`, read only when the panel opens or the app starts and kept for a day. Nothing about the person is sent, and offline the panel says **Couldn't check for updates**. See [the suite page](https://github.com/neogentrics/rt-markdown-reader/blob/main/docs/app-suite.md#updates-and-compatibility) |
| `status` | "3 launches planned" or "Importing a report". Never any figures, and nothing when locked |

### Proposed facts

Named for what they return. Each needs a key, and a locked project or vault answers `not_allowed`.

| Method | Answered by | Returns |
|---|---|---|
| `list_books` | RT Story Tracker | Permanent ID, title, series, number |
| `book_progress` | RT Story Tracker | Word count, chapters done, draft status |
| `published_facts` | This app | For a book: editions, formats, ISBNs, release dates, list prices and store links. **Never** royalties, costs or account details |
| `record_made` | This app, called by RT Press and RT Audio Studio | Says a file was finished, with its book, format, page count or length, and date. For audio, it also gives the voice type and who read it. It lands on a list for you to accept, because the rule is that a request never changes anything by itself |

## Replacing an audiobook

The two apps split this job. RT Audio Studio makes and checks the audio. This app tracks which recording is live on each store, what
rights it has and which are waiting to be replaced. When a new recording arrives through `record_made`, you choose what it
replaces. Uploading it to the store stays with you, and you mark it live here.

## Files that stay here

App Link carries no sales, royalties, costs or logins, even between linked apps. The suite promises that a link shares only what
an app owns for others to use, and the money isn't shared.

## What the other plans need to know

Left in the shared notes for the RT Press and RT Audio Studio sessions: the shape of `record_made`, and that this app records what they made,
so they don't need their own edition, ISBN or price fields.
