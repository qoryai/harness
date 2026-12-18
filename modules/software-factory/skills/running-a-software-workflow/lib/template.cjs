// The process template of this module, process.yaml, two folders above this skill's folder:
// the artifact types that Qory Apiary reads from it, as far as the draft checks need them.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The folder of the module of this skill. Where qory copied the skill into the plugin folder of
// a runtime, as in each walled run, it is that plugin folder, and the other files of the module
// are in <home>/modules.
const MODULE = path.join(__dirname, '..', '..', '..');
// The name of that module, as lib/run-lists.cjs has it.
const NAME = 'software-factory';
const PROCESS = path.join(MODULE, 'process.yaml');
// The folder of the JSON Schema files of the types of this module.
const SCHEMAS = path.join(__dirname, '..', 'schemas');

let limits = null;

// processText returns the text of process.yaml of the composed module NAME, which moduleFolders
// of lib, the library of core, finds from MODULE, or else of MODULE. It throws the Missing of
// a file that cannot be read, which no session can fix.
function processText(lib) {
  const module = lib.moduleFolders(MODULE).find(({ name }) => name === NAME);
  const file = module ? path.join(module.folder, 'process.yaml') : PROCESS;
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    throw Object.assign(new lib.Missing('Compose the harness with qory again: process.yaml ' +
      'cannot be read.', [`${file} cannot be read.`]), { fault: 'harness' });
  }
}

// sizeLimit returns the size_limit of type under artifact_types in process.yaml, in bytes:
// the most that Qory Apiary takes for a file of the type, so that a draft check refuses what
// a push refuses. It reads the file once, as processText reads it for lib. A type with no
// size_limit there is a fault of the harness, and sizeLimit throws.
function sizeLimit(type, lib) {
  if (!limits) {
    limits = new Map();
    const text = processText(lib).replace(/\r\n?/g, '\n');
    const start = text.indexOf('\nartifact_types:\n');
    let name = null;
    for (const line of start < 0 ? [] : text.slice(start + 1).split('\n').slice(1)) {
      if (/^\S/.test(line)) break;
      const entry = /^ {2}- name: ([a-z0-9-]+)$/.exec(line);
      if (entry) name = entry[1];
      const limit = /^ {4}size_limit: ([0-9]+)$/.exec(line);
      if (limit && name) limits.set(name, Number(limit[1]));
    }
  }
  if (!limits.has(type)) {
    throw new Error(`Set size_limit of ${type} under artifact_types in ${PROCESS}.\n` +
      'The draft check of the type reads it there.');
  }
  return limits.get(type);
}

// trackIds returns the id of each track under tracks of the process template text, in order:
// the tracks that a gate offers and that a condition names. text is process.yaml unless a test
// gives another.
function trackIds(text = fs.readFileSync(PROCESS, 'utf8')) {
  const all = text.replace(/\r\n?/g, '\n');
  const start = all.indexOf('\n  tracks:\n');
  const ids = [];
  for (const line of start < 0 ? [] : all.slice(start + 1).split('\n').slice(1)) {
    if (/^ {0,2}\S/.test(line)) break;
    const entry = /^ {4}- id: ([a-z0-9-]+)$/.exec(line);
    if (entry) ids.push(entry[1]);
  }
  return ids;
}

// startStages returns { id, name } of each stage in start_stage.from of process.yaml, in that
// order: the stages where a work item taken in from a change request can start. It reads the
// process.yaml of the composed module, as processText of lib finds it, and the name of each
// stage from the stage lists. An id of no stage is left out.
function startStages(lib) {
  const text = processText(lib).replace(/\r\n?/g, '\n');
  const from = /\n {6}start_stage:\n(?: {8}.*\n)*? {8}from: \[([^\]\n]*)\]/.exec(text);
  const names = new Map([...text.matchAll(/\n {8}- id: (st_[0-9a-z]+)\n {10}name: (.+)/g)]
    .map(([, id, name]) => [id, name]));
  return (from ? from[1].split(',') : []).map((id) => id.trim()).filter((id) => names.has(id))
    .map((id) => ({ id, name: names.get(id) }));
}

module.exports = { SCHEMAS, sizeLimit, startStages, trackIds };
