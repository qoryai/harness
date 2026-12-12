// The record of each report that report took, in .reports/results.json.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  Missing, NAME, isObject, parseJson, readFile, sha256, withLock, writeJson,
} = require('./base.cjs');

// results reads the reports of root from .reports/results.json, in the order report took
// them, or [] with no such file. Each is { file, agent, sha256, passed }.
function results(root) {
  const file = path.join(root, '.reports', 'results.json');
  if (!fs.existsSync(file)) return [];
  const data = parseJson(readFile(file, file), file, 'reports');
  if (!data.reports.every((one) => isObject(one) && typeof one.file === 'string' &&
    NAME.test(one.agent || '') && typeof one.sha256 === 'string' &&
    typeof one.passed === 'boolean')) {
    throw new Missing('Write each entry of reports in results.json as an object with file, ' +
      `agent, sha256 and passed.\n${file} has an entry in another form.`);
  }
  return data.reports;
}

// record adds file, the report of agent with text, to .reports/results.json of root, with
// passed true, since report checks no text. The same bytes as the newest entry of file, as the
// same agent, add no entry. It reads and writes results.json under the lock
// results.json.lock, as withLock takes it, so that reports taken at once lose no entry.
function record(io, root, agent, file, text) {
  const store = path.join(root, '.reports', 'results.json');
  withLock(io, store, 'report', () => {
    const all = results(root);
    const entry = { file: path.basename(file), agent, sha256: sha256(text), passed: true };
    const newest = all.findLast((one) => one.file === entry.file);
    if (!newest || newest.agent !== agent || newest.sha256 !== entry.sha256) {
      all.push(entry);
      writeJson(store, { reports: all });
    }
  });
}

module.exports = { results, record };
