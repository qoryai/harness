// commands: the check commands that the composed modules offer for this checkout, as
// lib/check-commands.cjs reads them.
//
//   commands [--inputs <path> [--only-with-target]]
//       prints one line per module that offers a command for a kind of a plan, targeted or
//       serve, `<kind> | <command> | <test files> | <result file> | <format> | module:
//       <name>`, with `App address: <url>` after the line of serve. With no line, it prints
//       "No module offers check commands.". With --only-with-target, a run whose inputs.json
//       has no target reads no checkout, and the verb prints "No module offers check
//       commands: the run has no target.". Without it, the verb reads the checkout in every
//       run.
//   commands --inputs <path> --folder <name> [--only-with-target]
//       prints the same lines for the checkout of the folder <name> of the run: the folder of
//       the change request of that name in qory.change_requests of inputs.json, with why
//       source, below the working folder. A name that inputs.json does not list so, and a
//       folder that is no checkout, exit 3.
//
//   fixed --kind <kind> [--inputs <path> [--folder <name>]]
//       prints the command of <kind>, one of install, lint, types, build and test, for the
//       checkout of the working folder, as fixedOf of lib/check-commands.cjs works it out:
//       one line of JSON, {"install", "command", "result", "format"}. install and command are
//       null for none, and result and format none for a command that writes no result file.
//       The settings are those of the run's repository, or with --folder those of the entry
//       of the folder <name> in qory.change_requests of inputs.json. qory runs it in a clone
//       of a folder of the run, with no network. A fault exits 3 with one line, such as two
//       modules that offer the kind while the settings set no command for it.
//
// The settings are under harness.extensions.software-factory: read from the inputs.json of
// --inputs in a run, else from .qory/harness-report.json, as lib/repository-settings.cjs
// reads them. Neither verb writes a file. Exit 3 means that the checkout, a
// check-commands.json or the settings cannot be read.
'use strict';

const path = require('node:path');

const git = require('../lib/git.cjs');
const { takeInputs, takeValue } = require('../lib/limits.cjs');
const repositorySettings = require('../lib/repository-settings.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

// The flag of a caller whose run may have no target, and then has no checkout to read.
const ONLY_WITH_TARGET = '--only-with-target';
// The flag of the name of a folder of the run other than the working folder.
const FOLDER = '--folder';
// The flag of the kind of fixed.
const KIND = '--kind';

module.exports = (lib) => {
  const {
    Missing, FIXED, brief, fixedCommand, hasTarget, isTop, lastingFolders, lineText,
    offeredCommands,
  } = lib;

  // folderOf returns { top, folder, settings } of the folder name of the run, below top, the
  // working folder, as lastingFolders reads qory.change_requests of inputs: the top folder of
  // its checkout, its path below top, and the settings of its entry, as entryExtensions reads
  // them. An entry with no harness_extensions exits 3, as inputs with no
  // qory.harness_extensions do. With clone true, top is a clone of that folder, and the folder
  // of the checkout is top.
  function folderOf(io, inputs, top, name, clone = false) {
    const got = repositorySettings.readQory(top, inputs, io.env);
    if (got.problem) throw new Missing('Give --inputs the inputs.json that qory wrote for the run.',
      [`${got.problem}.`]);
    const folders = lastingFolders(got.qory);
    const folder = folders && folders.get(name);
    if (!folder) {
      const names = folders && folders.size ? `The run has ${[...folders.keys()].join(', ')}.`
        : 'The run has none.';
      throw new Missing(`Give ${FOLDER} the name of a folder of the run.`, [`${brief(name, 56)} ` +
        'is none. A folder of the run is the folder of a change request that every run of the ' +
        `work item has. ${names}`]);
    }
    const found = clone ? top : path.join(top, folder);
    if (!clone && !isTop(found, io.env)) {
      throw new Missing('Start the run again: the folder of the change request is no checkout.',
        [`${folder} has no checkout of its own.`]);
    }
    const settings = repositorySettings.entryExtensions(got.qory, folder);
    if (settings.problem) throw new Missing(settings.problem, settings.more);
    return { top: found, folder, settings: settings.settings };
  }

  function run(io, args) {
    const { value: name, rest } = takeValue(args, FOLDER);
    const { inputs } = takeInputs(rest.filter((arg) => arg !== ONLY_WITH_TARGET));
    if (args.includes(ONLY_WITH_TARGET) && !hasTarget(path.resolve(io.cwd, inputs))) {
      io.print([], 'No module offers check commands: the run has no target.');
      return 0;
    }
    const working = git.top(Missing, io.cwd, io.env);
    const got = name === undefined ? repositorySettings.read({ inputs, top: working, env: io.env })
      : { problem: null, ...folderOf(io, inputs, working, name) };
    if (got.problem) throw new Missing(got.problem, got.more);
    const { lines } = offeredCommands({ plugin: io.plugin, env: io.env, top: got.top || working });
    if (!lines.length) {
      io.print([], 'No module offers check commands.');
      return 0;
    }
    io.out.write(`${lines.map(lineText).join('\n')}\n`);
    return 0;
  }

  // fixed prints the command of kind for the checkout of io.cwd, with the settings of inputs,
  // or of the entry of the folder name. A Missing exits 3 with its lines on one line.
  function fixed(io, kind, inputs, name) {
    try {
      const top = git.top(Missing, io.cwd, io.env);
      const got = name === undefined ? repositorySettings.read({ inputs, top, env: io.env })
        : { problem: null, ...folderOf(io, inputs, top, name, true) };
      if (got.problem) throw new Missing(got.problem, got.more);
      const found = fixedCommand({ plugin: io.plugin, env: io.env, top, settings: got.settings,
        kind, folder: got.folder || '.' });
      io.out.write(`${JSON.stringify(found)}\n`);
      return 0;
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      io.err.write(`${[error.message, ...error.more].join(' ').replace(/\s*\n\s*/g, ' ')}\n`);
      return 3;
    }
  }

  // fixedArgs returns { kind, inputs, name, why } of args, the arguments of fixed, with why the
  // fix of arguments in another form, or null.
  function fixedArgs(args) {
    const { value: kind, rest } = takeValue(args, KIND);
    const { value: name, rest: more } = takeValue(rest, FOLDER);
    const { inputs, rest: other } = takeInputs(more);
    const why = !FIXED.includes(kind) ? `Give ${KIND} one of ${FIXED.join(', ')}.`
      : name === null ? `Give ${FOLDER} the name of one folder of the run.`
        : inputs === null ? INPUTS_USAGE
          : other.length ? `Give fixed no argument but ${KIND}, --inputs <path> and ${FOLDER}.`
            : name !== undefined && inputs === undefined ? `Give ${FOLDER} with --inputs <path>.`
              : null;
    return { kind, inputs, name, why };
  }

  return {
    fixed: {
      usage: [`fixed ${KIND} <kind> [--inputs <path> [${FOLDER} <name>]]`],
      args: (io, flag, rest) => fixedArgs(flag === undefined ? [] : [flag, ...rest]).why,
      run: (io, flag, rest) => {
        const { kind, inputs, name } = fixedArgs([flag, ...rest]);
        return fixed(io, kind, inputs, name);
      },
    },
    commands: {
      usage: [`commands [--inputs <path> [${FOLDER} <name>] [${ONLY_WITH_TARGET}]]`],
      args: (io, flag, rest) => {
        const all = flag === undefined ? [] : [flag, ...rest];
        const { value: name, rest: args } = takeValue(all, FOLDER);
        if (name === null) return `Give ${FOLDER} the name of one folder of the run.`;
        const only = args.filter((arg) => arg === ONLY_WITH_TARGET).length;
        const { inputs, rest: other } = takeInputs(args.filter((arg) => arg !== ONLY_WITH_TARGET));
        if (inputs === null) return INPUTS_USAGE;
        if (other.length || only > 1) {
          return `Give commands no argument but --inputs <path>, ${FOLDER} <name> and ` +
            `${ONLY_WITH_TARGET}.`;
        }
        if (inputs === undefined && name !== undefined) {
          return `Give ${FOLDER} with --inputs <path>.`;
        }
        return only && inputs === undefined ? `Give ${ONLY_WITH_TARGET} with --inputs <path>.`
          : null;
      },
      run: (io, flag, rest) => run(io, flag === undefined ? [] : [flag, ...rest]),
    },
  };
};
