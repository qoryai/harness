// report: the record of an agent's report, after the agent returns. It checks none of its
// text.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  Missing, STARTED, folderOf, given, inside, readFile,
} = require('../lib/base.cjs');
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

// unwritten prints, for file, a report file of agent that does not exist, that the session
// writes the report that the agent returned to it and runs report again. It records nothing.
// The last line has no path, so that no cut removes its end.
function unwritten(io, agent, file) {
  io.print([`Write the report that ${agent} returned to its file, whole and unchanged.\n` +
    `${file} does not exist.`], `Checked the report of ${agent}: no file. Write the report ` +
    'that it returned, then run report again.');
  return 1;
}

// report records the report file of agent, by the agent or the session, in results.json.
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
  record(io, root, agent, real, readFile(real, file));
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
        // The skills may pass --returned with two values: report ignores them.
        if (rest.length === 1 || (rest.length === 4 && rest[1] === '--returned')) return null;
        return 'Give report one agent, one file and, after --returned, a last word and a count.';
      },
      // The record uses the agent without the prefix of the runtime.
      run: (io, what, rest) => report(io, STARTED.exec(what)[1], rest[0]),
    },
  },
};
