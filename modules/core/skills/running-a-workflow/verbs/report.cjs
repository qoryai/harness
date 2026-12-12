// report: the record of an agent's report, after the agent returns. It checks no text but a
// Blocked: line that a stop of a skill finds.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  Missing, STARTED, folderOf, given, inside, plural, readFile, sha256,
} = require('../lib/base.cjs');
const { markPassed, runKey } = require('../lib/notes.cjs');
const { record } = require('../lib/reports.cjs');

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
// The skills pass them; report reads neither.
const RETURNED_WORD = /^[a-z][a-z-]{0,39}$/;
const RETURNED_COUNT = /^(?:0|[1-9][0-9]{0,3})$/;

// unwritten prints, for file, a report file of agent that does not exist, that the session
// writes the report that the agent returned to it and runs report again. It records nothing.
// The last line has no path, so that no cut removes its end.
function unwritten(io, agent, file) {
  io.print([`Write the report that ${agent} returned to its file, whole and unchanged.\n` +
    `${file} does not exist.`], `Checked the report of ${agent}: no file. Write the report ` +
    'that it returned, then run report again.');
  return 1;
}

// stopFindings returns the finding of each Blocked: line of text that a stop of the registry
// matches and finds, as finding(reason, root) of the stop returns it. A line that matches no
// stop, or whose stop finds nothing, is no finding.
function stopFindings(io, text, root) {
  const found = [];
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.startsWith('Blocked:')) continue;
    const reason = line.slice('Blocked:'.length).trim();
    const form = io.registry().stops.find((one) => one.test(reason));
    const finding = form && form.finding ? form.finding(reason, root) : null;
    if (finding) found.push(finding);
  }
  return found;
}

// report records the report file of agent, by the agent or the session, in results.json, and
// adds the mark of the report to the role notes of agent (lib/notes.cjs, markPassed). A
// report with a finding of stopFindings exits 1 and records nothing: the agent fixes it.
function report(io, agent, file) {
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
  const text = readFile(real, file);
  const found = stopFindings(io, text, root);
  if (found.length) {
    io.print(found, `Checked the Blocked: line of the report of ${agent}: ` +
      `${plural(found.length, 'finding')}. Start ${agent} again with these findings to fix ` +
      'its report.');
    return 1;
  }
  const run = runKey(io, root, 'report');
  record(io, root, agent, real, text);
  markPassed(io, root, run, agent, path.basename(real), sha256(text));
  io.print([], `Recorded the report of ${agent}.`);
  return 0;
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
      // The record uses the agent without the prefix of the runtime.
      run: (io, what, rest) => report(io, STARTED.exec(what)[1], rest[0]),
    },
  },
};
