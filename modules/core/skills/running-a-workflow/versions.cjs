#!/usr/bin/env node
// Copies the newest version of an artifact to the top of the artifact folder, and
// compares a draft with that version.
//
//   versions.cjs copy <type> <N>
//   versions.cjs compare <type> <N> <file>...
//
// <file> is each file that the push would send. compare compares every file byte for byte,
// also each page of a mockup. It prints one line per changed, added or dropped file, such as
// `changed: proposal.md`, or the one line `Same as <type> version <N>.` when every file is the
// same.
//
// Exit status: 0 when copy copied or compare compared, also when it found a change. 1 when a
// path is missing, outside the artifact folder, or a link. 2 for wrong arguments.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { moduleFolders } = require('./lib/module-folders.cjs');
const { pluginFolder } = require('./lib/plugin.cjs');

const TYPE = /^[a-z-]+$/;
const NUMBER = /^[0-9]+$/;
const USAGE = 'Usage: versions.cjs copy <type> <N> | compare <type> <N> <file>...';

class Refusal extends Error {}

// inside reports whether the real path of file is under root.
function inside(file, root) {
  const relative = path.relative(root, file);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

// artifactsOf returns the artifact folder that the tool guard uses: folder of hooks/end-gate.cjs
// of the core module in the harness home of script, from the working folder. With no core
// module, it is .qory/artifacts of the working folder.
function artifactsOf(script) {
  const core = moduleFolders(pluginFolder(script)).find(({ name }) => name === 'core');
  if (!core) return path.resolve('.qory', 'artifacts');
  return require(path.join(core.folder, 'hooks', 'end-gate.cjs')).folder(process.cwd());
}

// versionFiles returns the regular files of <root>/<type>/main/v<N>/, by name.
function versionFiles(root, type, number) {
  const dir = path.join(root, type, 'main', `v${number}`);
  let real;
  try {
    real = fs.realpathSync(dir);
  } catch {
    throw new Refusal(`Pull ${type} version ${number} first.\n${dir} does not exist.`);
  }
  if (!inside(real, root)) {
    throw new Refusal(`Use a version under the artifact folder.\n${dir} is not under ${root}.`);
  }
  const files = new Map();
  for (const entry of fs.readdirSync(real, { withFileTypes: true })) {
    if (entry.isFile()) files.set(entry.name, path.join(real, entry.name));
  }
  return files;
}

function copy(root, type, number) {
  const files = versionFiles(root, type, number);
  for (const [name, from] of files) {
    const to = path.join(root, name);
    if (fs.lstatSync(to, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Refusal(`Copy over no link.\n${to} is a link.`);
    }
    fs.copyFileSync(from, to);
  }
  return `Copied ${files.size} files of ${type} version ${number}.`;
}

// compare returns one line per file that changed, was added or was dropped, and none when
// the draft equals the version.
function compare(root, type, number, given) {
  const version = versionFiles(root, type, number);
  const draft = new Map();
  const seen = new Set();
  for (const file of given) {
    let real;
    try {
      real = fs.realpathSync(file);
    } catch {
      throw new Refusal(`Name a file that exists.\n${file} does not exist.`);
    }
    if (!inside(real, root) || !fs.statSync(real).isFile()) {
      throw new Refusal('Name a file under the artifact folder.\n' +
        `${file} is no file under ${root}.`);
    }
    const name = path.basename(real);
    if (seen.has(name)) {
      throw new Refusal(`Name each file once.\nTwo files are named ${name}.`);
    }
    seen.add(name);
    draft.set(name, real);
  }
  const lines = [];
  for (const [name, file] of draft) {
    if (!version.has(name)) lines.push(`added: ${name}`);
    else if (!fs.readFileSync(file).equals(fs.readFileSync(version.get(name)))) {
      lines.push(`changed: ${name}`);
    }
  }
  for (const name of version.keys()) {
    if (!draft.has(name)) lines.push(`dropped: ${name}`);
  }
  return lines;
}

function main(argv, deps = {
  artifacts: artifactsOf(process.argv[1]), out: process.stdout, err: process.stderr,
}) {
  const [verb, type, number, ...files] = argv;
  const wrong = (why) => {
    deps.err.write(`${why}\n${USAGE}\n`);
    return 2;
  };
  if (verb !== 'copy' && verb !== 'compare') return wrong('Start with copy or compare.');
  const given = (value) => (value === undefined ? 'missing' : value);
  if (!TYPE.test(type || '')) {
    return wrong(`Give a type of lower-case letters and hyphens.\nThe argument is ${given(type)}.`);
  }
  if (!NUMBER.test(number || '')) {
    return wrong(`Give a version number of digits.\nThe argument is ${given(number)}.`);
  }
  if (verb === 'copy' && files.length) return wrong('Give copy only a type and a number.');
  if (verb === 'compare' && !files.length) return wrong('Give compare each file of the push.');
  try {
    let root;
    try {
      root = fs.realpathSync(deps.artifacts);
    } catch {
      throw new Refusal(`Pull the work item's artifacts first.\nThe artifact folder ` +
        `${deps.artifacts} does not exist.`);
    }
    if (verb === 'copy') {
      deps.out.write(`${copy(root, type, number)}\n`);
      return 0;
    }
    const lines = compare(root, type, number, files);
    deps.out.write(lines.length ? `${lines.join('\n')}\n` : `Same as ${type} version ${number}.\n`);
    return 0;
  } catch (error) {
    // The lines after the first line of a refusal are its cause, indented as checks.cjs
    // indents them.
    deps.err.write(`${error instanceof Refusal ? error.message.replace(/\n/g, '\n  ')
      : error.stack}\n`);
    return 1;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main };
