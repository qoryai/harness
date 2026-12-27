#!/usr/bin/env node
// Copies the newest version of an artifact to the top of the artifact folder, compares a
// draft with that version, and prints the time of a version.
//
//   versions.cjs copy <type> <N>
//   versions.cjs compare <type> <N> <file>...
//   versions.cjs time <type> <N> [--into <file>]
//   versions.cjs time [--into <file>]
//
// copy writes a .json file that is one line with line breaks, because Read shows only the
// start of a long line.
//
// <file> is each file that the push would send. compare compares every file, also each page
// of a mockup, byte for byte, and a .json file by its value. It prints one line per changed,
// added or dropped file, such as `changed: proposal.md`, or the one line `Same as <type>
// version <N>.` when every file is the same. After a change of the questions, two more lines
// have the ids of the questions that are new and that changed, for their reviewer:
// `New questions: q8` and `Changed questions: none`.
//
// time <type> <N> prints the `at` that index.json has for version <N> of <type>. time alone
// prints the largest `at` of index.json, of any type, approvals included, as newestAt of
// types/questions.cjs finds it: the time that a run takes when it pushes no version. With
// --into, time also writes the time that it prints in <file>, a JSON draft such as
// questions.json, in place of each `at` that is `pending`, and changes no other byte.
//
// Exit status: 0 when copy copied, time printed a time, or compare compared, also when it
// found a change. 1 when a path is missing, outside the artifact folder, or a link, when
// index.json has no such time, or when <file> of --into is no JSON. 2 for wrong arguments.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const { cleanLine, isObject, sameContent, short } = require('./lib/base.cjs');
const { moduleFolders } = require('./lib/module-folders.cjs');
const { pluginFolder } = require('./lib/plugin.cjs');
const { newestAt } = require('./types/questions.cjs');

const TYPE = /^[a-z-]+$/;
const NUMBER = /^[0-9]+$/;
const USAGE = 'Usage: versions.cjs copy <type> <N> | compare <type> <N> <file>... | ' +
  'time [<type> <N>] [--into <file>]';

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

// broken returns bytes, the content of the file name, with line breaks when it is JSON on one
// line, else as they are.
function broken(name, bytes) {
  if (!name.endsWith('.json') || bytes.toString('utf8').trimEnd().includes('\n')) return bytes;
  try {
    return `${JSON.stringify(JSON.parse(bytes), null, 2)}\n`;
  } catch {
    return bytes;
  }
}

function copy(root, type, number) {
  const files = versionFiles(root, type, number);
  for (const [name, from] of files) {
    const to = path.join(root, name);
    if (fs.lstatSync(to, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Refusal(`Copy over no link.\n${to} is a link.`);
    }
    fs.writeFileSync(to, broken(name, fs.readFileSync(from)));
  }
  return `Copied ${files.size} files of ${type} version ${number}.`;
}

// time returns the `at` of version number of type in index.json, or the largest `at` of
// index.json with no type.
function time(root, type, number) {
  const file = path.join(root, 'index.json');
  let real;
  try {
    real = fs.realpathSync(file);
  } catch {
    throw new Refusal(`Pull the work item's artifacts first.\n${file} does not exist.`);
  }
  if (!inside(real, root) || !fs.statSync(real).isFile()) {
    throw new Refusal(`Pull the work item's artifacts again.\n${file} is no file under ${root}.`);
  }
  let index;
  try {
    index = JSON.parse(fs.readFileSync(real, 'utf8'));
  } catch {
    throw new Refusal(`Pull the work item's artifacts again.\n${file} is no JSON.`);
  }
  const list = (value) => (Array.isArray(value) ? value.filter(
    (one) => one !== null && typeof one === 'object') : []);
  if (type === undefined) {
    const newest = newestAt(index);
    if (!newest || newest.at === null) {
      throw new Refusal('Push a version first.\nindex.json has no time.');
    }
    return newest.at;
  }
  const version = list(index.artifacts)
    .filter((artifact) => artifact.type === type && artifact.name === 'main')
    .flatMap((artifact) => list(artifact.versions))
    .find((one) => one.number === Number(number));
  if (!version || typeof version.at !== 'string' || Number.isNaN(Date.parse(version.at))) {
    throw new Refusal(`Pull ${type} again.\nindex.json has no time of ${type} version ` +
      `${number}.`);
  }
  return version.at;
}

// givenFile returns the real path of file, a file of the call under root.
function givenFile(root, file) {
  let real;
  try {
    real = fs.realpathSync(file);
  } catch {
    throw new Refusal(`Name a file that exists.\n${file} does not exist.`);
  }
  if (!inside(real, root) || !fs.statSync(real).isFile()) {
    throw new Refusal(`Name a file under the artifact folder.\n${file} is no file under ${root}.`);
  }
  return real;
}

// setTime writes at in place of each `at` that is `pending` in file, a JSON draft under root.
// In a JSON text, the quotes of a string are escaped, so no text of a question matches.
function setTime(root, file, at) {
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Refusal(`Write to no link.\n${file} is a link.`);
  }
  const real = givenFile(root, file);
  const bytes = fs.readFileSync(real);
  try {
    JSON.parse(bytes);
  } catch {
    throw new Refusal(`Name a JSON file.\n${file} is no JSON.`);
  }
  // latin1 keeps each byte as it is.
  fs.writeFileSync(real, bytes.toString('latin1').replace(/(?<!\\)("at"\s*:\s*)"pending"/g,
    (_, key) => `${key}${JSON.stringify(at)}`), 'latin1');
}

// compare returns one line per file that changed, was added or was dropped, and none when
// the draft equals the version.
function compare(root, type, number, given) {
  const version = versionFiles(root, type, number);
  const draft = new Map();
  const seen = new Set();
  for (const file of given) {
    const real = givenFile(root, file);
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
    else if (!sameContent(file, version.get(name))) lines.push(`changed: ${name}`);
  }
  for (const name of version.keys()) {
    if (!draft.has(name)) lines.push(`dropped: ${name}`);
  }
  const main = 'questions.json';
  if (type === 'questions' && lines.length && version.has(main) && draft.has(main)) {
    lines.push(...questionLines(version.get(main), draft.get(main)));
  }
  return lines;
}

// questionLines returns the lines with the ids of the questions of the file now that the file
// before lacks, and of those that differ from it in more than the time they were asked or
// decided. It returns none when a file has no list of questions, which check finds.
function questionLines(before, now) {
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8')).questions.filter(isObject);
  const timeless = (question) => {
    const copy = structuredClone(question);
    for (const key of ['asked', 'decision']) if (isObject(copy[key])) delete copy[key].at;
    return copy;
  };
  let old;
  let questions;
  try {
    old = new Map(read(before).map((question) => [question.id, timeless(question)]));
    questions = read(now);
  } catch {
    return [];
  }
  const ids = (list) => list.map(({ id }) => short(cleanLine(id))).join(', ') || 'none';
  return [`New questions: ${ids(questions.filter(({ id }) => !old.has(id)))}`,
    `Changed questions: ${ids(questions.filter((question) => old.has(question.id) &&
      !isDeepStrictEqual(timeless(question), old.get(question.id))))}`];
}

function main(argv, deps = {
  artifacts: artifactsOf(process.argv[1]), out: process.stdout, err: process.stderr,
}) {
  // into is the draft of --into, the last two arguments of time.
  const into = argv[0] === 'time' && argv.at(-2) === '--into' ? argv.at(-1) : undefined;
  const [verb, type, number, ...files] = into === undefined ? argv : argv.slice(0, -2);
  const wrong = (why) => {
    deps.err.write(`${why}\n${USAGE}\n`);
    return 2;
  };
  if (!['copy', 'compare', 'time'].includes(verb)) {
    return wrong('Start with copy, compare or time.');
  }
  const given = (value) => (value === undefined ? 'missing' : value);
  // time alone prints the largest `at`, and takes no type.
  const alone = verb === 'time' && type === undefined;
  if (!alone && !TYPE.test(type || '')) {
    return wrong(`Give a type of lower-case letters and hyphens.\nThe argument is ${given(type)}.`);
  }
  if (!alone && !NUMBER.test(number || '')) {
    return wrong(`Give a version number of digits.\nThe argument is ${given(number)}.`);
  }
  if (verb === 'copy' && files.length) return wrong('Give copy only a type and a number.');
  if (verb === 'time' && files.length) {
    return wrong('Give time only a type and a number, and --into with one file.');
  }
  if (verb === 'compare' && !files.length) return wrong('Give compare each file of the push.');
  try {
    let root;
    try {
      root = fs.realpathSync(deps.artifacts);
    } catch {
      throw new Refusal(`Pull the work item's artifacts first.\nThe artifact folder ` +
        `${deps.artifacts} does not exist.`);
    }
    if (verb === 'time') {
      const at = time(root, type, number);
      if (into !== undefined) setTime(root, into, at);
      deps.out.write(`${at}\n`);
      return 0;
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
