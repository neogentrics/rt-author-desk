'use strict';
// App Link: Recon Towers apps on one computer find each other and link once. The rules are in docs/app-link.md in the rt-markdown-reader repo,
// and this follows them. It is RT Story Tracker's code with this app's name in it, and with one thing left out on purpose: this app has nothing
// to give over App Link. It answers `hello`, `pair`, `unlink` and `status`, and takes `record_made`, word from RT Press that a book is finished,
// which goes on a list for the person to accept (made-list.js). What `status` says is always "idle".
//
// WHAT IS NOT HERE, ON PURPOSE, AND MUST NOT BE ADDED WITHOUT THE OWNER'S SAY-SO:
//  - No way to read the library: no sales, royalties, costs, accounts or logins. This file takes nothing from the library, the vault or the money
//    code, and test/app-link.test.cjs fails if it starts to. docs/design/vault-and-privacy.md: logins and personal money are never sent over
//    App Link, whatever is linked.
//  - No `facts` or `get_fact`, the requests another app uses to ask for what an app owns. They are left out so there is nothing to ask.
//  - `open_document` is answered with `not_allowed`: this app takes no documents yet. It doesn't use Electron: the caller gives it somewhere to
//    keep keys, a way to ask the person and a way to say whether keys can be kept safely.
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { UPDATE, linkability, validVersion } = require('../shared/suite-apps');

const PROTOCOL = 1;
// The oldest protocol this app will link with. It only goes up when a security fix needs it to, and then an older app is told it needs an update to
// link. An ordinary release never changes it.
const MIN_PROTOCOL = 1;
const APP_ID = 'rt-author-desk';
const APP_NAME = 'RT Author Desk';
// The formats of document this app takes, and the kinds it does something with. It takes none, so it says none. (A missing `kinds` means an older app.)
const ACCEPTS = [];
const KINDS = [];
// The only requests this app answers. test/app-link.test.cjs holds this list, so a new one can't be added without that test being read.
const METHODS = ['hello', 'pair', 'open_document', 'unlink', 'status', 'record_made'];
// Who may send word of a finished book.
const MAKERS = ['rt-press'];
const MAX_LINE = 8 * 1024 * 1024;
const ASK_MS = 120000;
const CALL_MS = 5000;
const DECLINED_MS = 30000; // An app that's been told no can't keep asking.

const validId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id);

// A refusal with a reason other apps can act on.
class LinkError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function endpointFor(dir, platform = process.platform) {
  if (platform !== 'win32') return path.join(dir, 'app-link.sock');
  return `\\\\.\\pipe\\rt-app-link-${crypto.createHash('sha256').update(dir.toLowerCase()).digest('hex').slice(0, 16)}`;
}

// Only ever a pipe or socket on this computer, whatever a file in the folder says.
function validEndpoint(endpoint, platform = process.platform) {
  if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 1024) return false;
  if (platform === 'win32') return /^\\\\\.\\pipe\\[^\\/]+$/.test(endpoint);
  return path.isAbsolute(endpoint);
}

// A name another app gave us, safe to show: no control characters, nothing that reverses the text around it.
function cleanName(name, fallback = '') {
  if (typeof name !== 'string') return fallback;
  return name.replace(/[\u0000-\u001f\u007f-\u009f\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim().slice(0, 80) || fallback;
}

// What `record_made` said, cleaned, or null when it isn't a finished printed book. Only these fields are kept, whatever else it sends.
function finishedBook(params) {
  const line = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim().slice(0, max) : '');
  const record = {
    book_id: line(params.book_id, 100), title: line(params.title, 300), author: line(params.author, 200), format: line(params.format, 20),
    pages: params.pages, trim: line(params.trim, 40), printer: line(params.printer, 60), isbn: line(params.isbn, 30), date: line(params.date, 10),
  };
  const day = /^\d{4}-\d{2}-\d{2}$/.test(record.date) ? new Date(`${record.date}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== record.date) return null;
  if (!record.book_id || !record.title || !['paperback', 'hardcover'].includes(record.format)) return null;
  if (!Number.isInteger(record.pages) || record.pages < 1 || record.pages > 10000) return null;
  return record;
}

function sameKey(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

// One request to another app, on its own connection.
function call(endpoint, method, params, timeout = CALL_MS) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(endpoint);
    let buffer = '';
    const stop = (done, value) => {
      clearTimeout(timer);
      sock.destroy();
      done(value);
    };
    const timer = setTimeout(() => stop(reject, new LinkError('timed_out', 'That app didn’t answer.')), timeout);
    sock.setEncoding('utf8');
    sock.on('error', () => stop(reject, new LinkError('not_running', 'That app isn’t running.')));
    sock.on('connect', () => sock.write(`${JSON.stringify({ id: 1, method, params })}\n`));
    sock.on('data', (chunk) => {
      buffer += chunk;
      if (buffer.length > MAX_LINE) {
        stop(reject, new LinkError('failed', 'That app sent too much.'));
        return;
      }
      const at = buffer.indexOf('\n');
      if (at < 0) return;
      let reply;
      try {
        reply = JSON.parse(buffer.slice(0, at));
      } catch {
        stop(reject, new LinkError('failed', 'That app sent something unreadable.'));
        return;
      }
      if (reply?.error) stop(reject, new LinkError(String(reply.error.code || 'failed'), cleanName(reply.error.message, 'That app couldn’t do it.')));
      else stop(resolve, reply?.result);
    });
  });
}

const MINE = { protocol: PROTOCOL, minProtocol: MIN_PROTOCOL, accepts: ACCEPTS };

const words = (list) => (Array.isArray(list) ? list.filter((word) => typeof word === 'string' && /^[a-z0-9._-]{1,32}$/.test(word)).slice(0, 12) : []);

// What another app says about itself, cleaned: a version number, the protocol it speaks and the oldest it accepts, the formats of document it
// takes, and the kinds it does something special with. An app that says nothing about kinds, as an older one does, has none. Whatever else it
// says is ignored. `fallback` is the file it left in the folder.
function describeHello(hello, fallback = {}) {
  const wanted = (value, otherwise) => (Number.isInteger(value) && value >= 1 && value <= 1000 ? value : otherwise);
  return {
    version: validVersion(hello?.version) ? hello.version : validVersion(fallback.version) ? fallback.version : '',
    protocol: wanted(hello?.protocol, fallback.protocol),
    minProtocol: wanted(hello?.minProtocol, 1),
    accepts: words(hello?.accepts),
    kinds: words(hello?.kinds),
  };
}

class AppLink {
  // load and save keep { id: { name, key } }. ask({ id, name }) resolves true or false: it is where the person says yes or no, and nothing is
  // linked without it. canKeep() says whether keys can be kept safely, as the system's encrypted storage does; where they can't, a link is refused
  // with `no_safe_store`. status() is not given anything to say, so the answer is always idle. received(record) takes a finished book onto the
  // list and says whether it did.
  constructor({ folder, dataDir, version, load, save, ask, received = null, canKeep = () => true, platform = process.platform, id = APP_ID, name = APP_NAME }) {
    Object.assign(this, { folder, dataDir, version, load, save, ask, received, canKeep, platform, id, name });
    this.server = null;
    this.asking = false;
    this.declined = new Map();
    this.file = path.join(folder, `${id}.json`);
  }

  get running() {
    return Boolean(this.server);
  }

  async start() {
    if (this.server) return;
    const endpoint = endpointFor(this.dataDir, this.platform);
    if (this.platform !== 'win32') fs.rmSync(endpoint, { force: true }); // Left behind by a crash.
    const server = net.createServer((sock) => this.serve(sock));
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(endpoint, resolve);
    });
    server.removeAllListeners('error');
    server.on('error', () => {});
    if (this.platform !== 'win32') fs.chmodSync(endpoint, 0o600);
    fs.mkdirSync(this.folder, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify({ protocol: PROTOCOL, id: this.id, name: this.name, version: this.version, endpoint }, null, 2));
    this.server = server;
  }

  async stop() {
    const { server } = this;
    this.server = null;
    fs.rmSync(this.file, { force: true });
    if (server) await new Promise((resolve) => { server.close(resolve); });
  }

  serve(sock) {
    let buffer = '';
    sock.setEncoding('utf8');
    sock.on('error', () => {});
    sock.on('data', (chunk) => {
      buffer += chunk;
      if (buffer.length > MAX_LINE) {
        sock.destroy();
        return;
      }
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        this.answer(sock, line);
      }
    });
  }

  async answer(sock, line) {
    let request;
    try {
      request = JSON.parse(line);
    } catch {
      sock.destroy();
      return;
    }
    let reply;
    try {
      reply = { id: request?.id, result: await this.handle(request?.method, request?.params && typeof request.params === 'object' ? request.params : {}) };
    } catch (error) {
      reply = error instanceof LinkError
        ? { id: request?.id, error: { code: error.code, message: error.message } }
        : { id: request?.id, error: { code: 'failed', message: `${this.name} couldn’t do that.` } };
    }
    if (!sock.destroyed) sock.write(`${JSON.stringify(reply)}\n`);
  }

  handle(method, params) {
    if (method === 'hello') return { protocol: PROTOCOL, minProtocol: MIN_PROTOCOL, app: this.id, name: this.name, version: this.version, accepts: ACCEPTS, kinds: KINDS };
    if (method === 'pair') return this.pairRequest(params);
    if (method === 'open_document') return this.openRequest(params);
    if (method === 'unlink') return this.unlinkRequest(params);
    if (method === 'status') return this.statusRequest(params);
    if (method === 'record_made') return this.madeRequest(params);
    throw new LinkError('unknown_method', `${this.name} doesn’t have that method.`);
  }

  // The app making this request, once its key has been checked.
  caller({ app: id, key }) {
    const links = this.load();
    const link = validId(id) && Object.hasOwn(links, id) ? links[id] : null;
    if (!link || !sameKey(key, link.key)) throw new LinkError('not_linked', 'That app isn’t linked. Link it first.');
    return { id, ...link };
  }

  // Another app asks to link. Nothing is linked unless the person says yes here, in this app, every time: a request that arrives is only ever a
  // question. That is also what makes another app's Link all safe, because it can open this app and ask, and cannot answer for the person.
  async pairRequest({ app: id, name, protocol, minProtocol, accepts }) {
    if (!validId(id) || id === this.id) throw new LinkError('bad_request', 'Give the app’s id.');
    // An app that says which protocol it speaks is checked. One that doesn't is taken to be the first protocol, as before.
    if (protocol !== undefined && !linkability({ mine: MINE, theirs: describeHello({ protocol, minProtocol, accepts }) }).ok) throw new LinkError('needs_update', `${UPDATE.needs}.`);
    const shown = cleanName(name);
    if (!shown) throw new LinkError('bad_request', 'Give the app’s name.');
    if (!this.canKeep()) throw new LinkError('no_safe_store', 'This computer has no safe place to keep the key.');
    if (this.asking) throw new LinkError('busy', `${this.name} is already asking something.`);
    if (Date.now() - (this.declined.get(id) ?? -Infinity) < DECLINED_MS) throw new LinkError('declined', 'The link was declined.');
    this.asking = true;
    let timer;
    try {
      const answer = await Promise.race([
        this.ask({ id, name: shown }),
        new Promise((resolve) => { timer = setTimeout(() => resolve('timed_out'), ASK_MS); }),
      ]);
      if (answer === 'timed_out') throw new LinkError('timed_out', 'Nobody answered.');
      if (answer !== true) {
        this.declined.set(id, Date.now());
        throw new LinkError('declined', 'The link was declined.');
      }
    } finally {
      clearTimeout(timer);
      this.asking = false;
    }
    const key = crypto.randomBytes(32).toString('hex');
    this.save({ ...this.load(), [id]: { name: shown, key } });
    return { key, app: this.id, name: this.name };
  }

  // This app takes no documents. A linked app is told so, in words, and an app that isn't linked is told that first.
  openRequest(params) {
    this.caller(params);
    throw new LinkError('not_allowed', `${this.name} doesn’t take documents.`);
  }

  // What this app is doing, for a linked app: nothing it can say. It never holds anything from the library.
  statusRequest(params) {
    this.caller(params);
    return { state: 'idle' };
  }

  // RT Press says a book is finished. It goes on the list; nothing in the library changes until the person accepts it.
  madeRequest(params) {
    const { id } = this.caller(params);
    if (!MAKERS.includes(id)) throw new LinkError('not_allowed', `${this.name} only takes finished books from RT Press.`);
    const record = finishedBook(params);
    if (!record) throw new LinkError('bad_request', 'Give the book’s id, title, format, page count and date.');
    if (this.received?.(record) !== true) throw new LinkError('declined', `${this.name} couldn’t add it to its list. Accept or dismiss what is waiting there, then send it again.`);
    return { ok: true };
  }

  unlinkRequest(params) {
    const { id } = this.caller(params);
    const links = this.load();
    delete links[id];
    this.save(links);
    return { unlinked: true };
  }

  // Every app that's left a file in the folder and answers.
  async found() {
    let names = [];
    try {
      names = fs.readdirSync(this.folder);
    } catch {
      return [];
    }
    const seen = await Promise.all(names.filter((name) => name.endsWith('.json') && name !== `${this.id}.json`).map(async (name) => {
      try {
        const info = JSON.parse(fs.readFileSync(path.join(this.folder, name), 'utf8'));
        // An app on another protocol is still found, so it can be told it needs an update. Whether it can be linked is decided below.
        if (!Number.isInteger(info?.protocol) || info.protocol < 1 || !validId(info.id) || `${info.id}.json` !== name || !validEndpoint(info.endpoint, this.platform)) return null;
        const hello = await call(info.endpoint, 'hello', {}, 1500);
        return { id: info.id, name: cleanName(info.name, info.id), endpoint: info.endpoint, ...describeHello(hello, info) };
      } catch {
        return null;
      }
    }));
    return seen.filter(Boolean);
  }

  async reach(id) {
    const found = (await this.found()).find((item) => item.id === id);
    if (!found) throw new LinkError('not_running', 'That app isn’t running.');
    if (!linkability({ mine: MINE, theirs: found }).ok) throw new LinkError('needs_update', `${UPDATE.needs}.`);
    return found;
  }

  // Asks another app to link with this one. The person answers over there.
  async pairWith(id) {
    if (!this.canKeep()) throw new LinkError('no_safe_store', 'This computer has no safe place to keep the key.');
    const other = await this.reach(id);
    const result = await call(other.endpoint, 'pair', { app: this.id, name: this.name, protocol: PROTOCOL, minProtocol: MIN_PROTOCOL, accepts: ACCEPTS }, ASK_MS + 5000);
    if (typeof result?.key !== 'string' || result.key.length < 32) throw new LinkError('failed', 'That app didn’t finish linking.');
    this.save({ ...this.load(), [id]: { name: other.name, key: result.key } });
    return { name: other.name };
  }

  // Forgets a link here, and tells the other app if it's there to hear it.
  async unlink(id) {
    const links = this.load();
    const link = links[id];
    if (!link) return;
    delete links[id];
    this.save(links);
    try {
      const other = await this.reach(id);
      await call(other.endpoint, 'unlink', { app: this.id, key: link.key });
    } catch {
      // It isn't running, or it has forgotten already.
    }
  }
}

module.exports = { ACCEPTS, APP_ID, APP_NAME, AppLink, KINDS, LinkError, METHODS, MIN_PROTOCOL, PROTOCOL, call, cleanName, describeHello, endpointFor, validEndpoint, validId };
