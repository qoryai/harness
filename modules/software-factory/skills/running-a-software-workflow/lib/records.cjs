// The records of the check runners: one JSON file per call of run or probe, but for a run that
// prints an earlier green (lib/earlier-green.cjs), and the output of each command it ran, in
// .reports/runs/ of the artifact folder, with what the command wrote to its Result file beside
// it. Each call writes files of a new name, so that calls at
// once need no lock, and the deny rules of .reports/**/*.json keep the records from an agent's
// edit. A check verb ends with finish: it exits 0 when its checks gave a result, red or green, and
// its last line says which, so that the runtime records no failed call for an expected red. It
// exits 1 only when a check gave no result, such as a missing tool, a time-out, no Result file,
// zero or skipped tests, or a changed locked file.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// The most names of files that a line lists.
const SHOWN = 5;

module.exports = (lib) => {
  const { Missing, writeJson } = lib;

  // lineOf returns the line that shows where the record id is.
  const lineOf = (id) => `The output and the record are in .reports/runs/, as ${id}.`;

  // resultLines returns the line that shows where the results of the failed runs are, for files,
  // the names of the copies that keepResult of lib/runner.cjs made, or none without a file. With
  // several, the names follow, at most SHOWN: the record has each.
  function resultLines(files) {
    if (!files.length) return [];
    if (files.length === 1) return [`Read the test results in .reports/runs/${files[0]}.`];
    const more = files.length - SHOWN;
    return [['Read the test results in these files of .reports/runs/:', ...files.slice(0, SHOWN),
      ...(more > 0 ? [`and ${more} more, which the record lists`] : [])].join('\n')];
  }

  // newRecord returns { id, line, log(at), write(data) } for a call: line is the line that
  // shows where the record is, log returns the path of the output file of its command number
  // at, and write writes the record.
  function newRecord(root) {
    const folder = path.join(root, '.reports', 'runs');
    try {
      fs.mkdirSync(folder, { recursive: true });
    } catch {
      throw new Missing(`Make the artifact folder writable.\n${folder} cannot be made.`);
    }
    const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}-` +
      crypto.randomBytes(3).toString('hex');
    return {
      id,
      line: lineOf(id),
      log: (at) => path.join(folder, `${id}-${at}.log`),
      write: (data) => writeJson(path.join(folder, `${id}.json`), { id, ...data }),
    };
  }

  // finish returns done(state, findings, last, extra, unknown) for the calls of record, whose
  // members are base: done writes the record with base, extra, state and the entries of
  // findings in one list, prints each finding as one text, then the lines of notes, which no
  // record has, the line of the record and last, and returns 1 when unknown is set, as a check
  // with no result has it, else 0.
  function finish(io, record, base) {
    return (state, findings, last, extra = {}, unknown = false, notes = []) => {
      record.write({ ...base, ...extra, state, reasons: findings.flat() });
      io.print([...findings.map((one) => [].concat(one).join('\n')), ...notes, record.line], last);
      return unknown ? 1 : 0;
    };
  }

  return { newRecord, finish, lineOf, resultLines };
};
