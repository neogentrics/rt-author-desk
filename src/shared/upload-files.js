'use strict';
// The files a store is sent (#48), and which of them each format has.
const KINDS = { interior: 'Interior (print pages)', cover: 'Cover', ebook: 'Ebook file', audio: 'Audio (a file or a folder)' };
const KINDS_FOR = { ebook: ['ebook', 'cover'], paperback: ['interior', 'cover'], hardcover: ['interior', 'cover'], 'large print': ['interior', 'cover'], audiobook: ['audio', 'cover'] };

function filesOf(edition) {
  try {
    const got = JSON.parse(edition?.upload_files || '{}');
    return got && typeof got === 'object' ? got : {};
  } catch {
    return {};
  }
}

module.exports = { KINDS, KINDS_FOR, filesOf };
