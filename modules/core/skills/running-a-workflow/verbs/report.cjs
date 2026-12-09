// report: the check of an agent's report, after the agent returns.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  MAX_BYTES, Missing, STARTED, folderOf, given, inside, plural, readFile, sha256,
} = require('../lib/base.cjs');
const { markPassed, runKey, startNotes } = require('../lib/notes.cjs');
const { agentNames } = require('../lib/plugin.cjs');
const { REPORT_FIXES, expected, record, reportCheck } = require('../lib/reports.cjs');

// absent returns { real, root } for file, a report file that does not exist, in .reports of
// an artifact folder of io: real is its path through the real path of the artifact folder, and
// root is that folder. It throws Missing for any other file that does not exist.
function absent(io, file) {
  const reports = path.dirname(path.resolve(io.cwd, file));
  let up;
  try {
    up = fs.realpathSync(path.dirname(reports));
  } catch {
    up = null;
  }
  const root = up === null ? undefined : io.artifacts.map((folder) => {
    try {
      return fs.realpathSync(path.resolve(io.cwd, folder));
    } catch {
      return null;
    }
  }).find((one) => one === up);
  const linked = () => fs.existsSync(reports) &&
    fs.realpathSync(reports) !== path.join(root, '.reports');
  if (!root || path.basename(reports) !== '.reports' || linked()) {
    throw new Missing(`Name a report file under .reports of the artifact folder.\n${file} ` +
      'does not exist.');
  }
  return { real: path.join(root, '.reports', path.basename(file)), root };
}

// unwritten records a failed check of the report file of agent at real in root, which the
// agent did not write, and prints the finding and whether to start the agent again.
function unwritten(io, agent, file, real, root) {
  fs.mkdirSync(path.dirname(real), { recursive: true });
  const failed = record(io, root, agent, real, '', false);
  const next = failed > REPORT_FIXES
    ? ` Start no fix: the report of ${agent} failed ${failed} checks in a row.`
    : ` Start ${agent} again with these findings to fix its report: fix ${failed} of ` +
      `${REPORT_FIXES}.`;
  io.print([`Write your report to its file, whole, as you return it.\n${agent} returned, and ` +
    `${file}, the file of its report, does not exist.`], `Checked the report of ${agent}: its file; 1 finding.${next}`);
  return 1;
}

// report checks the report file of agent, by the agent or the session, records the result, and
// prints the findings and whether to start the agent again to fix the report.
function report(io, agent, file) {
  let real;
  try {
    real = fs.realpathSync(file);
  } catch {
    const missing = absent(io, file);
    return unwritten(io, agent, file, missing.real, missing.root);
  }
  const root = folderOf(io, real);
  if (!inside(real, path.join(root, '.reports'))) {
    throw new Missing('Write the report under .reports of the artifact folder.\n' +
      `${file} is not under ${path.join(root, '.reports')}.`);
  }
  const shape = expected(io.plugin, agent, [io.plugin], io.registry().records);
  const size = fs.statSync(real).size;
  const text = readFile(real, file);
  const run = runKey(io, root, 'report');
  const mine = { file: path.basename(real), sha256: sha256(text) };
  const findings = size > MAX_BYTES
    ? [`Cut the report to at most ${MAX_BYTES / 1024} KB.\nThe report of ${agent} has ${size} ` +
      'bytes.']
    : reportCheck(text, agent, shape, agentNames(io.plugin), io.registry().stops,
      io.registry(), startNotes(root, run, agent, mine), root);
  let checked = 'size, last word, lists and Blocked: line';
  if (size > MAX_BYTES) {
    checked = 'its size';
  } else if (shape.point) {
    checked = 'size, last word, lists, Blocked: line and Point: lines';
  }
  const failed = record(io, root, agent, real, text, !findings.length);
  if (!findings.length) markPassed(io, root, run, agent, mine.file, mine.sha256);
  let next = '';
  if (failed > REPORT_FIXES) {
    next = ` Start no fix: the report of ${agent} failed ${failed} checks in a row.`;
  } else if (failed) {
    next = ` Start ${agent} again with these findings to fix its report: fix ${failed} of ` +
      `${REPORT_FIXES}.`;
  }
  io.print(findings, `Checked the report of ${agent}: ${checked}; ` +
    `${plural(findings.length, 'finding')}.${next}`);
  return findings.length ? 1 : 0;
}

module.exports = {
  verbs: {
    report: {
      usage: ['report <agent> <file>'],
      args(io, what, rest) {
        if (!STARTED.test(what || '')) {
          return 'Give an agent as <agent> or <prefix>:<agent>.\nThe argument is ' +
            `${given(what)}.`;
        }
        return rest.length === 1 ? null : 'Give report one agent and one file.';
      },
      // The check and its record use the agent without the prefix of the runtime.
      run: (io, what, rest) => report(io, STARTED.exec(what)[1], rest[0]),
    },
  },
};
