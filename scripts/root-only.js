// The rule of the proofs for an interpreter (lib/proof-parsers.cjs of
// running-a-software-workflow), for the tests to skip where the machine breaks it: the real
// file of the interpreter and each folder above it, up to /, belong to root, and no group or
// other user can write them.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// rootOnly reports whether file follows the rule.
function rootOnly(file) {
  let at;
  try {
    at = fs.realpathSync(file);
  } catch {
    return false;
  }
  for (;; at = path.dirname(at)) {
    const stat = fs.lstatSync(at);
    if (stat.uid !== 0 || (stat.mode & 0o022) !== 0) return false;
    if (at === path.dirname(at)) return true;
  }
}

// firstOnPath returns the first file name in an absolute folder of the list PATH, or null.
function firstOnPath(name, list) {
  for (const folder of (list || '').split(path.delimiter)) {
    if (!path.isAbsolute(folder)) continue;
    const file = path.join(folder, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch {
      // Not in this folder.
    }
  }
  return null;
}

module.exports = { rootOnly, firstOnPath };
