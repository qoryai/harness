#!/usr/bin/env node
// The dump of one file by a parser plugin, for the proofs of lib/proof-parsers.cjs.
//
//   parse-dump.cjs <plugin file> <parsers folder> <variant> <mode> <data as JSON>
//
// with the file on stdin.
//
// The plugin is a file of a folder parsers of a module, which lib/proof-parsers.cjs found and
// trusts. variant is a value of its extensions, and mode is comment, text or look:
// - comment: the parse tree without comments, so that two files whose dumps are equal differ in
//   comments and white space only. A comment that a tool reads (a type check directive, a
//   bundler or linter marker, a hint, a conditional comment) stays in the dump with its text;
// - text: the tree with each text value that a person reads masked, by the display positions
//   and the deny list of the data (lib/display-positions.cjs, lib/text-deny.cjs). Any other
//   string stays in the dump, as code. Every comment stays in the dump;
// - look: the tree with each value of colour, typography, spacing, border, corner radius and
//   shadow masked, by the tables of the data. Layout, @font-face and anything that loads a file
//   never mask. Every comment stays in the dump.
// The dump ends with a line LAYOUT: the text with the comments left out and each masked value
// replaced by a mark (lib/layout.cjs), so that a change of white space outside them differs too.
// It prints the lines that the dump of the plugin returns and exits 0. A file that does not
// parse exits 2 with "parse error: <reason>" on stderr, and a package that the folder lacks
// exits 3 with "missing <package>". The plugin loads each package with load, which requires it
// by its absolute path in the folder, and runs nothing of the file. The caller sets a time
// limit and an empty environment.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const helpers = require('./parser-helpers.cjs');

const [plugin, folder, variant, mode, dataText] = process.argv.slice(2);
const data = JSON.parse(dataText || '{}');
const source = fs.readFileSync(0);
const text = source.toString('utf8');

function fail(reason, code = 2) {
  process.stderr.write(code === 2 ? `parse error: ${String(reason).split('\n')[0]}\n`
    : `${reason}\n`);
  process.exit(code);
}

// load returns the package of the folder, or the file of a package, as name says, such as
// web-tree-sitter/web-tree-sitter.cjs: require() by its absolute path, and for a package that is
// an ES module, the import of the file that its package.json exports.
async function load(name) {
  const where = path.join(folder, name);
  const [root] = /^(?:@[^/]+\/)?[^/]+/.exec(name);
  if (!fs.existsSync(path.join(folder, root, 'package.json'))) fail(`missing ${root}`, 3);
  try {
    return require(where);
  } catch (error) {
    if (error.code !== 'ERR_REQUIRE_ESM') throw error;
    const meta = JSON.parse(fs.readFileSync(path.join(where, 'package.json'), 'utf8'));
    const entry = meta.exports && meta.exports['.'];
    const file = typeof entry === 'string' ? entry : (entry && (entry.import || entry.default)) ||
      meta.module || meta.main;
    return import(pathToFileURL(path.join(where, file)).href);
  }
}

async function main() {
  const lines = await require(plugin).dump({ text, source, variant, mode, data, load, fail,
    helpers });
  process.stdout.write(`${lines.join('\n')}\n`);
}

main().catch((error) => {
  process.stderr.write(`parse error: ${String(error && error.message).split('\n')[0]}\n`);
  process.exit(2);
});
