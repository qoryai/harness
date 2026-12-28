// The record of each report that report took, in .reports/results.json.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  Missing, NAME, isObject, parseJson, readFile, sha256, withLock, writeJson,
} = require('./base.cjs');
const { memberRun } = require('./run-id.cjs');

// results reads the reports of root from .reports/results.json, in the order report took
// them, or [] with no such file. Each is { file, agent, sha256 }, and has session, qory.session,
// when a session on the computer of a member took it.
function results(root) {
  const file = path.join(root, '.reports', 'results.json');
  if (!fs.existsSync(file)) return [];
  const data = parseJson(readFile(file, file), file, 'reports');
  if (!data.reports.every((one) => isObject(one) && typeof one.file === 'string' &&
    NAME.test(one.agent || '') && typeof one.sha256 === 'string')) {
    throw new Missing('Write each entry of reports in results.json as an object with file, ' +
      `agent and sha256.\n${file} has an entry in another form.`);
  }
  return data.reports;
}

// record adds file, the report of agent with text, to .reports/results.json of root. The same
// bytes as the newest entry of file, as the same agent in the same session, add no entry. It
// reads and writes results.json under the lock results.json.lock, as withLock takes it, so that
// reports taken at once lose no entry.
function record(io, root, agent, file, text) {
  const store = path.join(root, '.reports', 'results.json');
  withLock(io, store, 'report', () => {
    const all = results(root);
    const member = memberRun(io);
    const entry = { file: path.basename(file), agent, sha256: sha256(text),
      ...(member ? { session: member.session } : {}) };
    const newest = all.findLast((one) => one.file === entry.file);
    if (!newest || newest.agent !== agent || newest.sha256 !== entry.sha256 ||
      newest.session !== entry.session) {
      all.push(entry);
      writeJson(store, { reports: all });
    }
  });
}

module.exports = { results, record };
