// logs: prints the work item as `qory work-item show` does, without the logs of the failed
// checks, and writes each log of the open note to a numbered file: the newest note of the
// event change.checks_failed, when its event.key is HEAD. event.failed_checks of that note is a
// list of at most CHECKS objects { name, log }, with log, the end of the output of the step that
// failed, left out when the forge gave none. A name is outside text, so the file is
// FOLDER/<n>.log of the artifact folder, <n> the place of the check in the list. After the work
// item, it prints one line for each check, with its file or that it has none. A list of another
// form counts as no logs, and a line says so. With no list, the work item prints unchanged.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('../lib/git.cjs');

const FOLDER = '.reports/failed-checks';
const CHECKS = 5;
// The most characters of a log.
const LOG = 65536;

module.exports = (lib) => {
  const { Missing, artifactFolder, isObject, plainLine, plural, quote } = lib;

  // valid reports whether list has the form of event.failed_checks.
  const valid = (list) => Array.isArray(list) && list.length <= CHECKS && list.every((one) =>
    isObject(one) && typeof one.name === 'string' && (one.log === undefined ||
      (typeof one.log === 'string' && [...one.log].length <= LOG)));

  // write writes text, the log of a check, to file, with real line breaks and no other control
  // character but a tab.
  function write(file, text) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\t\n]/gu, ''));
    } catch {
      throw new Missing(`Make the artifact folder writable.\n${file} cannot be written.`);
    }
  }

  // linesOf writes the logs of list, event.failed_checks of the open note, and returns the lines
  // to print after the work item.
  function linesOf(io, list) {
    if (list === undefined) return ['No failed check has a log.'];
    if (!valid(list)) {
      return [`Go on without the logs: failed_checks is no list of at most ${CHECKS} checks ` +
        `with a name and a log of at most ${LOG} characters.`];
    }
    const root = artifactFolder(io);
    const lines = list.map(({ name, log }, at) => {
      if (!log) return `No log of ${quote(name)}.`;
      const file = `${FOLDER}/${at + 1}.log`;
      write(path.join(root, file), log);
      return `Log of ${quote(name)}: ${file}`;
    });
    return [...lines, `Wrote ${plural(list.filter((one) => one.log).length, 'log')}.`];
  }

  function run(io) {
    const { ran, item } = lib.workItemShow(lib.qoryPath(), io.env, io.spawn);
    if (!isObject(item)) {
      throw new Missing('End the run as when `work-item show` fails.\n`qory work-item show` ' +
        `printed no work item${ran.stderr ? `: ${lib.qoryOutput(ran)}` : '.'}`);
    }
    const events = (Array.isArray(item.notes) ? item.notes : []).filter((note) =>
      isObject(note) && note.kind === 'event' && isObject(note.event) &&
      note.event.kind === 'change.checks_failed').map((note) => note.event);
    const lists = events.map((event) => event.failed_checks);
    for (const event of events) delete event.failed_checks;
    const newest = events.at(-1);
    const open = lists.at(-1) !== undefined &&
      newest.key === git.head(git.top(Missing, io.cwd, io.env), io.env);
    const lines = linesOf(io, open ? lists.at(-1) : undefined);
    io.out.write(`${[JSON.stringify(item, null, 2), ...lines.map(plainLine)].join('\n')}\n`);
    return 0;
  }

  return {
    logs: {
      usage: ['logs'],
      args: (io, flag) => (flag === undefined ? null : 'Give logs no argument.'),
      run,
    },
  };
};

module.exports.FOLDER = FOLDER;
