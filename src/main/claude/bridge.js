'use strict';
// What Claude's helper speaks: MCP (JSON-RPC, one message per line). On Windows the helper is relay.ps1, which passes each message to the running
// app, and the app answers it here (server.js), so nothing about what may be read is decided outside the app.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const readline = require('node:readline');

const NAME = 'rt-author-desk';
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const NOT_RUNNING = 'RT Author Desk isn\u2019t reachable. Ask the author to open the app and turn on Connect Claude, in Preferences under Claude.';

const object = (properties, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
const tool = (name, description, inputSchema = object({})) => ({ name, description, inputSchema, annotations: { readOnlyHint: true } });
const TOOLS = [
  tool('get_library', 'The books in the library (with their ids, series, pen names and status) and the stores.'),
  tool('get_book', 'One book: its details, editions, ISBNs, credits, store listings and the prices in force today.', object({ book_id: { type: 'string', description: 'The book\u2019s id, as get_library gives it.' } }, ['book_id'])),
  tool('list_clashes', 'What the app has found that does not agree: listings, prices, ISBNs, release dates and distribution that overlap.'),
  tool('get_earnings', 'What was earned and paid, by currency and month. Only when the author has also switched on sales and royalties.'),
];

function version() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'package.json'), 'utf8')).version;
  } catch {
    return '0.0.0';
  }
}

// One short connection for each call. The key is read each time, because it changes whenever the connector starts.
function askApp(dir, method, params) {
  return new Promise((resolve, reject) => {
    let info;
    try {
      info = JSON.parse(fs.readFileSync(path.join(dir, 'connector.json'), 'utf8'));
    } catch {
      reject(new Error(NOT_RUNNING));
      return;
    }
    let waiting = '';
    let settled = false;
    let socket = null;
    const finish = (settle, answer) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      settle(answer);
    };
    socket = net.connect(info.endpoint, () => socket.write(`${JSON.stringify({ token: info.token, id: 1, method, params })}\n`));
    socket.setEncoding('utf8');
    socket.on('error', () => finish(reject, new Error(NOT_RUNNING)));
    socket.on('close', () => finish(reject, new Error(NOT_RUNNING)));
    socket.on('data', (chunk) => {
      waiting += chunk;
      const at = waiting.indexOf('\n');
      if (at < 0) return;
      let reply;
      try {
        reply = JSON.parse(waiting.slice(0, at));
      } catch {
        finish(reject, new Error(NOT_RUNNING));
        return;
      }
      if (reply.error) finish(reject, new Error(reply.error));
      else finish(resolve, reply.result);
    });
  });
}

// The answer to one JSON-RPC message, or null where none is owed.
async function respond(message, ask) {
  const { id, method, params } = message ?? {};
  if (id === undefined || id === null) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize':
      return ok({
        protocolVersion: PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[1],
        capabilities: { tools: {} },
        serverInfo: { name: NAME, title: 'RT Author Desk', version: version() },
        instructions: 'Reads the books, editions, store listings and clashes in the author\u2019s RT Author Desk library. It can change nothing. Sales and royalties are only there if the author switched them on.',
      });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: TOOLS });
    case 'tools/call':
      try {
        if (!TOOLS.some((tool) => tool.name === params?.name)) throw new Error('Unknown tool.');
        const result = await ask(params.name, params.arguments ?? {});
        return ok({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] });
      } catch (error) {
        return ok({ content: [{ type: 'text', text: error.message }], isError: true });
      }
    default:
      return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } };
  }
}

function main() {
  const at = process.argv.indexOf('--dir');
  const dir = at > 0 ? process.argv[at + 1] : '';
  const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let busy = 0;
  let ended = false;
  const leaveWhenDone = () => {
    if (ended && busy === 0) process.stdout.write('', () => process.exit(0));
  };
  lines.on('line', async (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
      return;
    }
    busy += 1;
    const reply = await respond(message, (name, args) => askApp(dir, name, args));
    if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
    busy -= 1;
    leaveWhenDone();
  });
  lines.on('close', () => {
    ended = true;
    leaveWhenDone();
  });
}

if (require.main === module) main();

module.exports = { NAME, NOT_RUNNING, PROTOCOLS, TOOLS, askApp, respond };
