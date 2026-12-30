// command: runs one change command that a composed module offers, as lib/change-commands.cjs
// reads the rows of change-commands.json.
//
//   command <name> [<argument>...] --inputs <path> [--folder <name>] [--in <path>]
//       runs the row of name whose when applies to the checkout, of the module that
//       change_commands.<name> in qory.yaml picks when two modules offer it, in the top folder of
//       the checkout, with each argument as a plain argument after the command, never as shell
//       text. Each {module} of the command is the folder of the module, in single quotes, so a row
//       runs a script that its module ships. Each argument matches the pattern of the row whole and
//       starts with no -, and a call gives at most the max of the row; a row with no arguments
//       takes none. The command runs with the environment of the session, without the variables
//       that mark an agent, as lib/supervise.cjs lists, so it reaches the network only through the
//       proxy of the wall, and for at most the limit of the fast checks.
//
// With --folder <name>, the command runs in the checkout of the folder of that name in
// qory.change_requests of inputs.json, as namedFolder of lib/start.cjs finds it, with the
// files of that checkout, the picks of that folder's entry and its limits, as run --folder
// does: a writer in that folder adds a package there. A name that the run lacks exits 3.
//
// With --in <path>, a folder of that checkout, such as one with a lockfile, the command runs in
// that folder, and when and writes of the row match the paths below it. The settings, the
// install and the fetch commands stay those of the top folder. A path with no file of the
// checkout below it exits 3.
//
// Before and after the command, the verb reads each tracked file and each untracked file that
// git does not ignore. The call fails when the command changed such a path that no glob of
// writes of the row matches, when it made a commit, or when it exits other than 0. A session with
// no wall runs no command, and the verb exits 3, except on the computer of a member (inRun of
// lib/run-id.cjs of core): there the command runs with the member's rights, as each check does.
// When the command passed and changed a path that a glob of when of the row matches, such as a
// lockfile, the verb runs the install command of the qory.yaml of the repository, for at most the
// limit of the full suite, as a row may change the lockfile alone, then each command of qory.fetch
// of inputs.json, in order, with the limit of the row: these fetch the binaries of a tool, such as
// its browsers, for the installed versions. They run in the top folder, and the call fails at the
// first that fails. It writes the record and the output of each command in .reports/runs/ of the
// artifact folder, as run does. It exits 0 when the command passed, 1 when it, the install or a
// fetch failed or it changed a path outside its writes, 2 for wrong arguments, and 3 when an input
// is missing, no module or two modules with no pick offer the name, the pick names a module that
// offers no such row, or the session has no wall.
'use strict';

const git = require('../lib/git.cjs');
const path = require('node:path');

const { limits, takeInputs, takeValue } = require('../lib/limits.cjs');
const { FOLDER_NAME } = require('../lib/start.cjs');
const repositorySettings = require('../lib/repository-settings.cjs');
const secrets = require('../lib/secrets.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

// The usage of the verb.
const USAGE = 'command <name> [<argument>...] --inputs <path> [--folder <name>] [--in <path>]';
// The line of a wrong --folder.
const FOLDER_LINE = 'Give --folder once, with the name of a folder of the run.';
// The line of a wrong --in.
const IN_LINE = 'Give --in once, with the path of a folder of the checkout.';
// A name, as schemas/change-commands.schema.json has it.
const NAME = /^[a-z][a-z0-9-]{0,39}$/;
// The most changed paths that the record lists.
const MAX_LISTED = 200;

module.exports = (lib) => {
  const { Missing, cut, plural, quote } = lib;
  const runner = require('../lib/runner.cjs')(lib);
  const { newRecord } = require('../lib/records.cjs')(lib);
  const change = require('../lib/change-commands.cjs')(lib);
  const starts = require('../lib/start.cjs')(lib);

  // split returns { inputs, folder, below, given } of rest, the arguments after the name: the
  // values of --inputs, --folder and --in, each undefined when not given, and the other
  // arguments, or { problem } for a --folder or an --in given twice or with a value of another
  // form.
  function split(rest) {
    const { inputs, rest: other } = takeInputs(rest);
    const { value: below, rest: more } = takeValue(other, '--in');
    if (below === null) return { problem: IN_LINE };
    const { value: folder, rest: given } = takeValue(more, '--folder');
    if (folder !== undefined && (folder === null || !FOLDER_NAME.test(folder))) {
      return { problem: FOLDER_LINE };
    }
    return { inputs, folder, below, given };
  }

  function args(io, name, rest) {
    if (!NAME.test(name || '')) {
      return 'Give command the name of a change command, such as add: lower-case letters, ' +
        'digits and -.';
    }
    const parts = split(rest);
    if (parts.problem) return parts.problem;
    const { inputs, given } = parts;
    if (!inputs) return INPUTS_USAGE;
    const bad = given.find((one) => one.startsWith('-'));
    return bad === undefined ? null : `Give command ${name} arguments that start ` +
      `with no -.\n${quote(secrets.shown(bad, secrets.secretValues(io.env)))} starts with -.`;
  }

  // stop returns a Missing of message and more with alone set: a stop that is no fault of the
  // input, so that no line on the input follows its lines.
  function stop(message, more) {
    const error = new Missing(message, more);
    error.alone = true;
    return error;
  }

  function run(io, name, rest) {
    const { inputs, folder, below, given } = split(rest);
    if (!lib.inRun(io)) {
      throw stop(`Run command ${name} in a walled run: it needs the wall's proxy.`,
        ['This session runs outside the wall of a run, so the command could reach any ' +
        'address.']);
    }
    const place = starts.namedFolder(io, inputs, folder, `command ${name}`);
    const top = git.top(Missing, place.cwd, io.env);
    // The when of a row matches tracked files, and untracked files that git does not ignore,
    // such as the config of a tool that the step added and has not committed.
    // With --in, only those below that folder count, by their path from it.
    const at = below === undefined ? '' : `${below.replace(/\/+$/, '')}/`;
    const files = lib.listed(git.ok(Missing, top, ['ls-files', '--cached', '--others',
      '--exclude-standard', '-z'], 'Run the verb in the checkout of the work',
    { env: io.env, raw: true, maxBuffer: git.MAX_LIST }))
      .filter((file) => file.startsWith(at)).map((file) => file.slice(at.length));
    if (at && !files.length) {
      throw stop(IN_LINE, [`The checkout has no file below ` +
        `${quote(cut(secrets.shown(below, secrets.secretValues(io.env)), 60))}.`]);
    }
    // The pick of qory.yaml, as the guard reads it to name the row that runs.
    const settings = repositorySettings.read({ inputs: path.resolve(io.cwd, inputs), top,
      env: io.env, folder: place.folder });
    if (settings.problem) throw new Missing(settings.problem, settings.more);
    const picks = change.picksOf(settings.settings);
    const got = change.rowFor(change.changeRows(io.plugin), files, name, picks);
    if (got.problem) throw stop(got.problem, got.more);
    if (got.modules) {
      throw stop(change.twoModules(got.modules[0], got.modules[1], name),
        [`Compose one module that offers it for this checkout, or set change_commands.${name} ` +
        'in qory.yaml to one of them.']);
    }
    if (!got.found) {
      throw stop(got.offered.length
        ? `Give command a name that a module offers: ${cut(got.offered.join(', '), 50)}.`
        : `Compose a module that offers command ${name}, then run it again.`,
      [`No module offers ${name} for this ${at ? 'folder' : 'checkout'}.${at ? ''
        : ' For a lockfile in a subfolder, add --in <path>.'}`]);
    }
    const { module, folder: home, row } = got.found;
    const values = secrets.secretValues(io.env);
    const problem = change.argumentProblem(got.found, given, values);
    if (problem) {
      io.print([problem], `Ran no command ${row.name} of ${module}.`);
      return 2;
    }
    const limit = limits({ inputs: path.resolve(io.cwd, inputs), top, env: io.env,
      folder: place.folder });
    if (limit.problem) throw new Missing(limit.problem, limit.more, limit.listed);
    const minutes = limit.minutes.fast_checks;
    const fetches = repositorySettings.fetch({ inputs: path.resolve(io.cwd, inputs), top,
      env: io.env });
    if (fetches.problem) throw new Missing(fetches.problem, fetches.more);
    const project = repositorySettings.commands({ inputs: path.resolve(io.cwd, inputs), top,
      env: io.env, folder: place.folder });
    if (project.problem) throw new Missing(project.problem, project.more);
    const record = newRecord(lib.artifactFolder(io));
    const head = git.head(top, io.env);
    const before = change.snapshot(top, io.env);
    const ran = runner.change({ cwd: path.join(top, at), name: row.name,
      command: change.filled(row, home), args: given, takes: Boolean(row.arguments), minutes,
      log: record.log(0), env: io.env, minuteMs: io.minuteMs, cap: runner.capOf(io),
      proc: io.proc, memoryEvents: io.memoryEvents });
    const after = change.snapshot(top, io.env);
    const changed = change.changedPaths(before.prints, after.prints);
    const findings = [...ran.findings.map((one) => one.join('\n'))];
    const outside = change.outsideFinding(row, changed, after.tracked, values, at);
    if (outside) findings.push(outside);
    const moved = git.head(top, io.env);
    if (moved !== head) {
      findings.push(`Undo the commit of command ${row.name}: it may change only files.\n` +
        `HEAD moved from ${head ? head.slice(0, 12) : 'no commit'} to ` +
        `${moved ? moved.slice(0, 12) : 'no commit'}.`);
    }
    // A command that changed a path of its when, such as a lockfile, changed the versions to
    // install: the install command of the repository runs after it, then each fetch command of
    // the modules, which can be a program that the install installs, until one fails.
    const later = { install: [], fetch: [] };
    if (!findings.length && change.changedWhen(row, changed, at)) {
      const { install } = project.commands;
      for (const [kind, command] of [...(install ? [['install', install]] : []),
        ...fetches.fetch.map((one) => ['fetch', one])]) {
        const log = record.log(later.install.length + later.fetch.length + 1);
        const got = runner.fetch({ cwd: top, when: `after command ${row.name}`, command, kind,
          minutes: kind === 'install' ? limit.minutes.full_suite : minutes, log, env: io.env,
          minuteMs: io.minuteMs, cap: runner.capOf(io), proc: io.proc,
          memoryEvents: io.memoryEvents });
        later[kind].push({ command, exit: got.result.exit, signal: got.result.signal,
          timed_out: Boolean(got.result.timedOut),
          ...(got.result.oomKilled ? { oom_killed: true } : {}),
          seconds: Math.round((got.result.ms || 0) / 1000), log: log.split('/').pop() });
        if (got.findings.length) {
          findings.push(...got.findings.map((one) => one.join('\n')));
          break;
        }
      }
    }
    const state = findings.length ? 'red' : 'green';
    record.write({ verb: 'command', ...(folder ? { folder } : {}),
      ...(at ? { in: at } : {}), name: row.name, module,
      command: row.command,
      arguments: given.map((one) => secrets.shown(one, values)), commit: head,
      changed: changed.slice(0, MAX_LISTED).map((one) => secrets.shown(one, values)),
      changed_count: changed.length, state,
      reasons: findings.flatMap((one) => one.split('\n')), limit_minutes: minutes,
      limit_source: limit.source, exit: ran.result.exit, signal: ran.result.signal,
      timed_out: Boolean(ran.result.timedOut),
      ...(ran.result.oomKilled ? { oom_killed: true } : {}),
      seconds: Math.round((ran.result.ms || 0) / 1000),
      logs: [record.log(0).split('/').pop(), ...[...later.install, ...later.fetch]
        .map((one) => one.log)], ...later, at: new Date().toISOString() });
    io.print([...findings, record.line], `Ran command ${row.name} of ${module}: ${state}, ` +
      `${plural(changed.length, 'path')} changed.`);
    return state === 'red' ? 1 : 0;
  }

  return {
    command: {
      usage: [USAGE],
      args,
      run,
    },
  };
};
