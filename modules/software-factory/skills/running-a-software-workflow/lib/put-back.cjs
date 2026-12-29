// The files that a check changes in a checkout: guard runs the commands of a check, and when
// every process of them has ended, it puts back each tracked file that they changed. A tool can
// write such a file on its own, as a dev server that adds a block to AGENTS.md, and freeze then
// refuses the step. guard decides from the state of the file alone, as nothing shows who wrote it:
// - A file that was as in HEAD before goes back to HEAD. Its changed content is first copied to
//   .reports/runs/<id>-changed/, so that an edit made during the check is not lost.
// - A file that was changed before, or that is in the Files of the running step, stays. Its
//   line names it.
// - A new file that git does not track stays, with no line.
// - A new Result file that git does not track goes, with no line: its content is beside the log
//   of the run (keepResult of lib/runner.cjs), and a later commit of every file would take it
//   in. One from before the check stays, with no line.
// When HEAD moved during the check, every other file stays. The state of the check does not change.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const git = require('./git.cjs');
const secrets = require('./secrets.cjs');

// The most files that a line names.
const SHOWN = 20;

module.exports = (lib) => {
  const { Missing, quote } = lib;
  const { changes } = require('./restore.cjs')(lib);
  const { newRecord } = require('./records.cjs')(lib);

  // stepFiles returns the Files of the running step of the build ledger in folder, '.' or the
  // name of a folder of the run, by plan, as readPlan of lib/plan.cjs returns it: paths, a folder
  // ending in /. With no running step, or a step that changes no file, it returns [], and null
  // when the Files are not known.
  function stepFiles(io, plan, folder = '.') {
    let step;
    try {
      const ledger = lib.readLedger(lib.artifactFolder(io));
      step = ledger && ledger.steps.findLast((row) => lib.isObject(row) &&
        row.state === 'running');
      if (!step || !lib.STEP.test(step.id)) return [];
      if (plan.fast && step.id === 'small-change') {
        return lib.trackFiles(plan.change).map((one) => lib.filesCell(one))
          .filter((one) => !one.problem && one.folder === folder).flatMap((one) => one.paths);
      }
      return plan.none ? null : lib.writeScope(plan, step.id, false, 'run', folder).paths;
    } catch (error) {
      if (error instanceof Missing) return null;
      throw error;
    }
  }

  // guard returns what body returns, the commands of a check, with the files of each of places
  // put back after it, also when body throws. A place is { top, name, files }: the top of a
  // checkout, its name as stepFiles takes it, and what stepFiles returns for it. The lines follow
  // the findings of the next print of io.
  function guard(io, places, body) {
    const root = lib.artifactFolder(io);
    const state = (top) => ({ head: git.head(top, io.env),
      files: changes(io.env, top, root, false) });
    const before = places.map((place) => state(place.top));
    try {
      return body();
    } finally {
      const lines = places.flatMap((place, at) => settle(io, root, place, before[at], state));
      const { print } = io;
      if (lines.length) {
        io.print = (findings, last) => {
          io.print = print;
          print([...findings, ...lines], last);
        };
      }
    }
  }

  // settle puts back the files of a place that differ from was, its state before the check, and
  // returns the lines.
  function settle(io, root, { top, name, files }, was, state) {
    let now;
    try {
      now = state(top);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return ['Look at git status: the files that this check changed could not be read.'];
    }
    const sign = (one) => (one ? `${one.kind} ${one.id} ${one.mode}` : 'clean');
    const results = lib.resultFiles(io, top, name);
    const back = [];
    const stay = [];
    for (const file of [...new Set([...was.files.keys(), ...now.files.keys()])].sort()) {
      const [old, one] = [was.files.get(file), now.files.get(file)];
      if (one && one.code === '??' && results.has(file)) {
        if (!old) fs.rmSync(path.join(top, file), { force: true });
        continue;
      }
      if (sign(old) === sign(one) || (!old && one.code === '??') ||
        [old, one].some((side) => side && side.kind === 'folder')) continue;
      const free = !old && was.head === now.head && files !== null && !lib.covers(files, file);
      (free ? back : stay).push(file);
    }
    const saved = back.length ? path.join('.reports', 'runs', `${newRecord(root).id}-changed`,
      name === '.' ? '' : name) : null;
    const done = back.filter((file) => {
      try {
        if (now.files.get(file).kind !== 'none') {
          fs.cpSync(path.join(top, file), path.join(root, saved, file),
            { recursive: true, verbatimSymlinks: true });
        }
        git.ok(Missing, top, ['checkout', 'HEAD', '--', file], 'Put the file back',
          { env: io.env });
        return true;
      } catch {
        stay.push(file);
        return false;
      }
    });
    return [
      ...(done.length ? [`Leave ${named(io, name, done, true)}` +
        (done.some((file) => now.files.get(file).kind !== 'none')
          ? `\nThe changed content is in ${saved}/.` : '')] : []),
      ...(stay.length ? [`Look at ${named(io, name, stay, false)}`] : []),
    ];
  }

  // named returns the words of files, a list of the place name, after the verb of a line, then a
  // line for each file: that they changed, and with back, that they were put back.
  function named(io, name, files, back) {
    const values = secrets.secretValues(io.env);
    const all = files.slice(0, SHOWN).map((file) =>
      quote(secrets.shown(name === '.' ? file : `${name}: ${file}`, values)));
    const one = files.length === 1;
    return [`${one ? 'this file' : `these ${files.length} files`}` +
      `${back ? ` as ${one ? 'it is' : 'they are'}` : ''}: ${one ? 'it' : 'they'} changed ` +
      `during this check${back ? ` and ${one ? 'was' : 'were'} put back` : ''}.`, ...all,
    ...(files.length > SHOWN ? [`and ${files.length - SHOWN} more`] : [])].join('\n');
  }

  return { guard, stepFiles };
};
