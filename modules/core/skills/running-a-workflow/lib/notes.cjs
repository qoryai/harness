// The record of the starts that got role notes, .reports/note-starts.json. verbs/notes.cjs
// writes the starts; verbs/report.cjs writes the marks of the reports, which no check reads.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  CONTROL_ALL, LOCAL, Missing, REFUSED, RUN, isObject, parseJson, short, withLock, writeJson,
} = require('./base.cjs');
const { runId } = require('./run-id.cjs');

// The heading of the list in which a report lists the role notes that its agent read.
const READ_HEADING = 'Role notes read:';

// The folder of the artifact folder that has the notes files, outside .reports.
const NOTES_FOLDER = '.notes';

// recordPath returns the path of the record under root, the artifact folder.
const recordPath = (root) => path.join(root, '.reports', 'note-starts.json');

// safeName reports whether name can be the name of a role note or of a module: text that is
// safe as one segment of a path. It is no empty text, no . or .., has no / \ or control
// character, and none of the invisible characters that REFUSED lists.
function safeName(name) {
  return typeof name === 'string' && name !== '' && name !== '.' && name !== '..' &&
    !/[/\\]/.test(name) && !new RegExp(CONTROL_ALL.source, 'u').test(name) &&
    !REFUSED.test(name);
}

// runKey returns the key of the run in the record for verb: the run id, as runId of
// lib/run-id.cjs reads it from the harness home, never from QORY_RUN_ID, else the key that
// begin wrote to .reports/local.json of root, else local, as starts counts under its <run>.
function runKey(io, root, verb) {
  const id = runId(io, verb);
  if (typeof id === 'string' && RUN.test(id)) return id;
  try {
    const data = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'local.json'), 'utf8'));
    if (isObject(data) && typeof data.key === 'string' && RUN.test(data.key)) return data.key;
  } catch {
    // No key of begin.
  }
  return LOCAL;
}

// forName returns an object with no prototype that has the own entries of value, so that a
// name such as constructor is a key like any other.
const forName = (value) => Object.assign(Object.create(null), value);

// unreadable returns the Missing for a record that cannot be read.
const unreadable = (file) => new Missing('Make .reports/note-starts.json readable, or remove ' +
  `it.\n${file} cannot be read.`);

// readRecord returns the record under root as { runs }, where runs maps a run key to an
// object that maps an agent to its list, oldest first. An entry of a list is a start,
// { notes, left_out, file, sha256 }: the names of the role notes that the start got and the
// names that matched and did not fit, and, for a start with a role note, the path of its
// notes file from root and the SHA-256 of that file; both are null otherwise. Or it is a mark
// of a report that report took, { passed, sha256 }: the file name of the report and its SHA-256.
// With no record, runs is empty. A record that cannot be read is a Missing.
function readRecord(root) {
  const file = recordPath(root);
  let stat;
  try {
    stat = fs.lstatSync(file);
  } catch (error) {
    if (error.code === 'ENOENT') return { runs: forName({}) };
    throw unreadable(file);
  }
  if (!stat.isFile()) throw unreadable(file);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    throw unreadable(file);
  }
  const data = parseJson(text, file, null);
  const broken = (detail) => new Missing('Write runs in note-starts.json as an object of runs, ' +
    `each of agents and lists of starts.\n${file} breaks this form: ${detail}.`);
  if (!(data !== null && typeof data === 'object' && isObject(data.runs))) {
    throw broken('it has no object runs');
  }
  const names = (list) => Array.isArray(list) && list.every(safeName);
  const hash = (value) => /^[0-9a-f]{64}$/.test(value || '');
  const runs = forName({});
  for (const [run, agents] of Object.entries(data.runs)) {
    if (!isObject(agents)) throw broken(`the run ${short(run)} is no object of agents`);
    runs[run] = forName(agents);
    for (const [agent, list] of Object.entries(agents)) {
      const fits = (one) => isObject(one) && (typeof one.passed === 'string'
        ? hash(one.sha256)
        : names(one.notes) && names(one.left_out) && (one.notes.length === 0 ||
          (/^\.notes\/[a-z0-9-]+-[0-9]+\.md$/.test(one.file || '') && hash(one.sha256))));
      if (!Array.isArray(list) || !list.every(fits)) {
        throw broken(`an entry of ${short(agent)} in ${short(run)} is in another form`);
      }
    }
  }
  return { runs };
}

// markPassed adds the mark of the report file, a report of agent with SHA-256 sum that report
// took, to the list of agent in run. It adds nothing when the record has no list of agent in
// run, or the list already ends with that mark. It reads and writes the record under its lock.
function markPassed(io, root, run, agent, file, sum) {
  const store = recordPath(root);
  if (!fs.existsSync(store)) return;
  withLock(io, store, 'report', () => {
    const record = readRecord(root);
    const agents = Object.hasOwn(record.runs, run) ? record.runs[run] : null;
    if (!agents || !Object.hasOwn(agents, agent)) return;
    const list = agents[agent];
    const last = list[list.length - 1];
    if (last && last.passed === file && last.sha256 === sum) return;
    list.push({ passed: file, sha256: sum });
    writeJson(store, record);
  });
}

module.exports = {
  READ_HEADING, NOTES_FOLDER, markPassed, readRecord, recordPath, runKey, safeName,
};
