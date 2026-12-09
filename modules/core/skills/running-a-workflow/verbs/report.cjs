// report: the check of an agent's report, after the agent returns.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  MAX_BYTES, Missing, STARTED, folderOf, given, inside, plural, readFile, sha256,
} = require('../lib/base.cjs');
const { markPassed, runKey, startNotes } = require('../lib/notes.cjs');
const { agentNames } = require('../lib/plugin.cjs');
const {
  REPORT_FIXES, expected, record, reportCheck, reportFacts,
} = require('../lib/reports.cjs');

// absent throws Missing for file, which does not exist, unless it is a report file in .reports
// of an artifact folder of io, and that .reports is no link.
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
}

// The values of --returned: a last word, as the agent files list them, or none, and a count.
const RETURNED_WORD = /^[a-z][a-z-]{0,39}$/;
const RETURNED_COUNT = /^(?:0|[1-9][0-9]{0,3})$/;

// unwritten prints, for file, a report file of agent that does not exist, that the session
// writes the report that the agent returned to it and runs report again. It records no check,
// so it counts as no fix. The last line has no path, so that no cut removes its end.
function unwritten(io, agent, file) {
  io.print([`Write the report that ${agent} returned to its file, whole and unchanged.\n` +
    `${file} does not exist.`], `Checked the report of ${agent}: no file. Write the report ` +
    'that it returned, then run report again.');
  return 1;
}

// report checks the report file of agent, by the agent or the session, records the result, and
// prints the findings and whether to start the agent again to fix the report. returned, when
// given, is { last, findings }: the last word and the count of findings of the report that the
// agent returned, 'none' for no last word. A file that differs in either is a finding, so that
// the check fails and counts with the fixes of the other findings.
function report(io, agent, file, returned = null) {
  let real;
  try {
    real = fs.realpathSync(file);
  } catch {
    absent(io, file);
    return unwritten(io, agent, file);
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
      io.registry(), startNotes(root, run, agent, mine), root, run);
  if (returned) {
    const facts = reportFacts(text, shape);
    const last = facts.last || 'none';
    if (last !== returned.last || facts.findings !== returned.findings) {
      findings.push('Write the report that you return to its file, whole and unchanged.\n' +
        `The file of ${agent} ends with ${last} and lists ${plural(facts.findings, 'finding')}; ` +
        `the report that it returned ends with ${returned.last} and lists ` +
        `${plural(returned.findings, 'finding')}.`);
    }
  }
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
      usage: ['report <agent> <file> [--returned <last word> <count>]'],
      args(io, what, rest) {
        if (!STARTED.test(what || '')) {
          return 'Give an agent as <agent> or <prefix>:<agent>.\nThe argument is ' +
            `${given(what)}.`;
        }
        if (rest.length === 1) return null;
        if (rest.length !== 4 || rest[1] !== '--returned') {
          return 'Give report one agent, one file and, after --returned, a last word and a count.';
        }
        if (!RETURNED_WORD.test(rest[2]) || !RETURNED_COUNT.test(rest[3])) {
          return 'Give --returned the last word of the returned report, or none, and its count ' +
            `of findings.\nThe values are ${given(rest[2])} and ${given(rest[3])}.`;
        }
        return null;
      },
      // The check and its record use the agent without the prefix of the runtime.
      run: (io, what, rest) => report(io, STARTED.exec(what)[1], rest[0], rest.length === 4
        ? { last: rest[2], findings: Number(rest[3]) } : null),
    },
  },
};
