// check and push: the checks of the files of one version of a type, by rules that need no
// judgment. The types are those of the registry; check also takes points. check exits 0 with
// or without findings, and its line of what it checked counts them, because a session acts on
// its findings; push exits 1 with findings, because qory reads that exit as the refusal.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Missing, folderOf } = require('../lib/base.cjs');
const { checkFiles } = require('../lib/drafts.cjs');
const { reviewPoints, runQory } = require('../lib/run-id.cjs');
const { pointsType } = require('../types/points.cjs');

// reportsOf returns the real path of the folder of points.json of a review session, as
// inputs.json of the harness home gives it, or null in any other session or when it cannot be
// read.
function reportsOf(io) {
  try {
    const reports = reviewPoints(runQory(io, 'check'));
    return reports && fs.realpathSync(reports);
  } catch (error) {
    if (error instanceof Missing || error.code === 'ENOENT') return null;
    throw error;
  }
}

// rootOf returns the artifact folder of the check of def on file. In a review session, its
// points.json belongs to the first artifact folder that exists.
function rootOf(io, def, file, reports) {
  let real = null;
  try {
    real = reports && fs.realpathSync(path.resolve(io.cwd, file));
  } catch {
    real = null;
  }
  if (def !== pointsType || !real || path.dirname(real) !== reports) return folderOf(io, file);
  const folder = io.artifacts.find((one) => fs.existsSync(path.resolve(io.cwd, one)));
  if (!folder) throw new Missing('Pull the artifacts first: no artifact folder exists.');
  return fs.realpathSync(path.resolve(io.cwd, folder));
}

// typeOf returns the type of the registry that verb takes by the name type, or null.
function typeOf(io, verb, type) {
  if (verb === 'check' && type === pointsType.type) return pointsType;
  return io.registry().types.find((def) => def.type === type) || null;
}

// args returns the fix for wrong arguments of verb, or null.
function args(verb) {
  return (io, what, rest) => {
    if (!typeOf(io, verb, what)) return `Give a type that the script checks: ${what}`;
    if (!rest.length) return `Give ${verb} each file of the ${what} version.`;
    return null;
  };
}

module.exports = {
  verbs: {
    check: {
      usage: ['check <type> [--inputs <file>] <file>...'],
      args: args('check'),
      run(io, what, rest) {
        const def = typeOf(io, 'check', what);
        const reports = def === pointsType ? reportsOf(io) : null;
        const root = rootOf(io, def, rest[0], reports);
        // What a module finds that the questions lack: the end check finds it again, so here
        // the session writes it before the review.
        const rule = what === 'questions' && io.registry().questions_due;
        const due = rule ? rule({ ...io, root }) : [];
        const { findings, last, told } = checkFiles('check', root, def, rest, io.home,
          io.plugin, undefined, null, { workingFolder: path.resolve(io.cwd), inputs: io.inputs,
            env: io.env, spawn: io.spawn, walled: io.walled, reports, due });
        io.print(findings, last);
        // io.print wrote the findings to stdout and the line of what the script checked to
        // stderr. The lines that the check of the type tells follow that line on stderr.
        if (told.length) io.err.write(`${told.join('\n')}\n`);
        return 0;
      },
    },
    push: {
      usage: ['push <type> [--inputs <file>] [--clone <folder>] <file>...'],
      args: args('push'),
      run(io, what, rest) {
        const cwd = fs.realpathSync(io.cwd);
        // The plugin gives the prefixes of ids, as the registry of typeOf reads them.
        const def = typeOf(io, 'push', what);
        const { findings, last } = checkFiles('push', cwd, def, rest, io.home, io.plugin, cwd,
          null, { workingFolder: cwd, inputs: io.inputs, clone: io.clone, env: io.env });
        io.print(findings, last);
        return findings.length ? 1 : 0;
      },
    },
  },
};
