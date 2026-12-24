'use strict';
// This app's side of App Link: whether it is on, where the keys of linked apps are kept, and what is asked of the person. The rules are in
// docs/design/working-with-the-suite.md, and the wire part is in app-link.js. It is off until the person turns it on, and while it is off nothing
// listens, nothing is written to the shared folder, and no other app can reach this one. It never reads the library: it is given none.
// Nothing here uses Electron: the app gives it the system's encrypted storage (`keeper`) and the question to ask (`ask`).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { APP_NAME, AppLink, validId } = require('./app-link');
const { sharedFolder } = require('./installed');
const { takeMarker } = require('./link-all-marker');

const LINKS_FILE = 'app-links.bin';

// A file is written beside itself and then moved into place, so a crash can't leave half of it. (It is written here and not taken from the library's
// code, because nothing App Link loads may be able to reach the library: test/app-link.test.cjs checks what it loads.)
function writeFileSafely(file, bytes) {
  const temp = `${file}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const handle = fs.openSync(temp, 'w');
  try {
    fs.writeSync(handle, bytes);
    fs.fsyncSync(handle);
  } finally {
    fs.closeSync(handle);
  }
  fs.renameSync(temp, file);
}

class Linking {
  // keeper is { available(), seal(text) -> bytes, open(bytes) -> text }. ask({ id, name }) resolves true when the person says yes in the app.
  // root is where this app keeps its own files, dataDir what the endpoint is made from, and packaged is true for an installed copy.
  // received(record) takes word of a finished book (see app-link.js).
  constructor({ settings, keeper, ask, received, root, dataDir = root, home, version, packaged = false, platform = process.platform }) {
    Object.assign(this, { settings, keeper, ask, received, root, dataDir, home, version, packaged, platform });
    this.file = path.join(root, LINKS_FILE);
    this.memory = null;
    this.server = null;
    // The one app the person has just said yes to linking with, from the question below, and until when. It is used once.
    this.agreed = null;
  }

  // Keys go in the system's encrypted storage. Where it has none, a link is refused (`no_safe_store`), and nothing is ever written to a file in
  // the open.
  load() {
    if (this.memory) return { ...this.memory };
    if (!this.keeper.available()) return {};
    try {
      const saved = JSON.parse(this.keeper.open(fs.readFileSync(this.file)));
      return saved && typeof saved === 'object' ? saved : {};
    } catch {
      return {};
    }
  }

  save(links) {
    if (!this.keeper.available()) {
      this.memory = { ...links };
      return;
    }
    writeFileSafely(this.file, this.keeper.seal(JSON.stringify(links)));
  }

  sharedFolder() {
    return sharedFolder({ home: this.home, packaged: this.packaged, platform: this.platform });
  }

  get on() {
    return this.settings.values.appLink === true;
  }

  // Makes what is listening match the switch. Called when the app starts and whenever a setting is saved. Off: it stops, and its file is removed.
  async apply() {
    if (!this.on) {
      await this.stop();
      return;
    }
    if (this.server) return;
    const server = new AppLink({
      folder: this.sharedFolder(),
      dataDir: this.dataDir,
      version: this.version,
      load: () => this.load(),
      save: (links) => this.save(links),
      ask: (who) => this.askOrAgreed(who),
      received: this.received,
      canKeep: () => this.keeper.available(),
      platform: this.platform,
    });
    await server.start();
    this.server = server;
  }

  // The person's click on the question below was a yes to linking with that one app, so its request to link isn't put to them a second time.
  // Anyone else, and the same app later, still gets the question.
  async askOrAgreed(who) {
    const { agreed } = this;
    this.agreed = null;
    if (agreed && agreed.id === who.id && Date.now() < agreed.until) return true;
    if (agreed && agreed.id !== who.id && Date.now() < agreed.until) this.agreed = agreed; // a request from someone else doesn't use it up
    return this.ask(who);
  }

  // Another app's Link all has just started this one (see link-all-marker.js). If App Link is already on, nothing more is needed: that app's request
  // to link arrives and is asked about as usual. If it is off, one question: Turn on App Link and link with that app? Yes turns it on and agrees to
  // that app's request; No changes nothing. `confirm({ id, name })` is the question, put by the app. Gives what happened.
  async startedByLinkAll(confirm) {
    const who = takeMarker(this.sharedFolder(), { id: 'rt-author-desk' });
    if (!who) return 'none';
    if (this.on) return 'on';
    if ((await confirm(who)) !== true) return 'declined';
    this.settings.save({ appLink: true });
    this.agreed = { id: who.id, until: Date.now() + 2 * 60 * 1000 };
    await this.apply();
    return 'turned-on';
  }

  async stop() {
    const { server } = this;
    this.server = null;
    await server?.stop();
  }

  // For Preferences: whether it is on, whether keys can be kept, and the apps that are linked (by name, never by key).
  status() {
    const linked = Object.entries(this.load()).filter(([id]) => validId(id)).map(([id, link]) => ({ id, name: String(link?.name ?? id).slice(0, 80) }));
    return { on: this.on, safe: this.keeper.available(), linked };
  }

  // The person removes a link here. The other app is told if it is there to hear it, and the key is forgotten either way.
  async remove(id) {
    if (!validId(id)) return this.status();
    if (this.server) await this.server.unlink(id);
    else {
      const links = this.load();
      delete links[id];
      this.save(links);
    }
    return this.status();
  }
}

// What the person reads when another app asks to link. The name is the other app's own claim, so it is quoted and the id is shown beside it.
function questionFor({ id, name }, { known = false } = {}) {
  return {
    type: 'question',
    title: `Link with ${name}?`,
    message: `Link with ${name}?`,
    detail: `“${name}” is asking to link with ${APP_NAME}${known ? '' : `, and it isn’t one of the Recon Towers apps this app knows (its id is “${id}”)`}.\n\n`
      + `Linking lets the two apps see each other and say what they are doing.${id === 'rt-press' ? ' RT Press can also send word that a book is finished, which waits on your Desk until you accept it.' : ''} ${APP_NAME} does not share your books, sales, royalties, accounts or logins over App Link.\n\n`
      + `Choose Link only if you opened ${name} and clicked Link there just now.`,
    buttons: ['Link', 'Not now'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };
}

module.exports = { LINKS_FILE, Linking, questionFor };
