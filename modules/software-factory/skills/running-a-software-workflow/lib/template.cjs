// The process template of this module, process.yaml, two folders above this skill's folder:
// the artifact types that Qory Apiary reads from it, as far as the draft checks need them.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PROCESS = path.join(__dirname, '..', '..', '..', 'process.yaml');
// The folder of the JSON Schema files of the types of this module.
const SCHEMAS = path.join(__dirname, '..', 'schemas');

let limits = null;

// sizeLimit returns the size_limit of type under artifact_types in process.yaml, in bytes:
// the most that Qory Apiary takes for a file of the type, so that a draft check refuses what
// a push refuses. It reads the file once. A type with no size_limit there is a fault of the
// harness, and sizeLimit throws.
function sizeLimit(type) {
  if (!limits) {
    limits = new Map();
    const text = fs.readFileSync(PROCESS, 'utf8').replace(/\r\n?/g, '\n');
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

module.exports = { SCHEMAS, sizeLimit, trackIds };
