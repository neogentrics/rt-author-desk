'use strict';
// What the parts of the Claude connection share: the error whose words may be passed on to Claude and the person, and a safe way to write a file.
const crypto = require('node:crypto');
const fs = require('node:fs');

class ToolError extends Error {}

function writeFileSafely(file, text) {
  const temp = `${file}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const handle = fs.openSync(temp, 'w');
  try {
    fs.writeSync(handle, text);
    fs.fsyncSync(handle);
  } finally {
    fs.closeSync(handle);
  }
  fs.renameSync(temp, file);
}

module.exports = { ToolError, writeFileSafely };
