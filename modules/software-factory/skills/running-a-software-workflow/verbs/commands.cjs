// commands: the check commands that the composed modules offer for this checkout, as
// lib/check-commands.cjs reads them.
//
//   commands [--inputs <path> [--only-with-target]]
//       prints one line per kind that a module offers a command for, and for targeted one
//       per module, `<kind> | <command> | <test files> | <result file> | <format> | module:
//       <name>`, with `App address: <url>` after the line of serve. After them, it prints one
//       line per change command that a module offers, `change | <name> | <command> | module:
//       <name>`, as lib/change-commands.cjs reads them, which the developer and the debugger
//       run with the verb command. With no check line, it prints "No module offers check
//       commands." after the change lines. It prints a finding when qory.yaml leaves the
//       module of a kind open: two modules offer the kind and qory.yaml picks neither, it picks
//       a module that offers no command for the kind, or it picks one for a kind that no module
//       offers. For targeted, two modules leave it open only when a tracked file matches the
//       tests of both. It then prints the lines of the other kinds first, the findings after
//       them, and the last line "Checked the module picks of qory.yaml: <n> findings.". It
//       exits 0, also with findings. With --only-with-target, a run whose inputs.json has no
//       target reads no checkout, and the verb prints "No module offers check commands: the
//       run has no target.". Without it, the verb reads the checkout in every run.
//   commands --inputs <path> --folder <name> [--only-with-target]
//       prints the same lines for the checkout of the folder <name> of the run: the folder of
//       the change request of that name in qory.change_requests of inputs.json, with why
//       source, below the working folder. The picks are those of the qory.yaml of that folder,
//       which qory writes in the entry as harness_extensions, and a finding names that file. A
//       name that inputs.json does not list so, a folder that is no checkout, and an entry with
//       no harness_extensions or one that is no map, exit 3.
//
// The picks are under harness.extensions.software-factory.check_commands: read from the
// inputs.json of --inputs in a run, else from .qory/harness-report.json, as
// lib/repository-settings.cjs reads them. It writes nothing. Exit 3 means that the checkout,
// a check-commands.json, a change-commands.json or the settings cannot be read.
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

module.exports = (lib) => {
  const { Missing, brief, hasTarget, isTop, lastingFolders, lineText, listed,
    offeredCommands } = lib;
  const change = require('../lib/change-commands.cjs')(lib);

  // changeLines returns the lines of the change commands that the modules of plugin offer for
  // the checkout of top: its tracked files, and its untracked files that git does not ignore,
  // as the verb command reads them.
  const changeLines = (plugin, top, env) => change.offeredLines(plugin, listed(git.ok(Missing,
    top, ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    'Run commands in the checkout of the work', { env, raw: true, maxBuffer: git.MAX_LIST })));

  // folderOf returns { top, folder, settings } of the folder name of the run, below top, the
  // working folder, as lastingFolders reads qory.change_requests of inputs: the top folder of
  // its checkout, its path below top, and the settings of its entry, as entryExtensions reads
  // them. An entry with no harness_extensions exits 3, as inputs with no
  // qory.harness_extensions do.
  function folderOf(io, inputs, top, name) {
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
    const found = path.join(top, folder);
    if (!isTop(found, io.env)) {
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
    const { lines, findings } = offeredCommands({ plugin: io.plugin, env: io.env,
      top: got.top || working, settings: got.settings, folder: got.folder || '.' });
    const all = [...lines.map(lineText), ...changeLines(io.plugin, got.top || working, io.env)];
    if (all.length) io.out.write(`${all.join('\n')}\n`);
    if (findings.length) {
      io.print(findings, `Checked the module picks of qory.yaml: ${findings.length} ` +
        `finding${findings.length === 1 ? '' : 's'}.`);
    } else if (!lines.length) {
      io.print([], 'No module offers check commands.');
    }
    return 0;
  }

  return {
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
