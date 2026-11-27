// commands: the check commands that the composed modules offer for this checkout, as
// lib/check-commands.cjs reads them.
//
//   commands [--inputs <path>]   prints one line per kind that a module offers a command for,
//                                `<kind> | <command> | <result file> | module: <name>`, with
//                                `App address: <url>` after the line of serve. With no line,
//                                it prints "No module offers check commands.". It exits 1
//                                when two modules offer one kind and qory.yaml picks neither,
//                                or picks a module that offers no command for its kind. With
//                                --inputs of a run with no target, it reads no checkout and
//                                prints "No module offers check commands: the run has no
//                                target.".
//
// The picks are under harness.extensions.software-factory.check_commands: read from the
// inputs.json of --inputs in a run, else from .qory/harness-report.json, as
// lib/repository-settings.cjs reads them. It writes nothing. Exit 3 means that the checkout,
// a check-commands.json or the settings cannot be read.
'use strict';

const path = require('node:path');

const git = require('../lib/git.cjs');
const { takeInputs } = require('../lib/limits.cjs');
const repositorySettings = require('../lib/repository-settings.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

module.exports = (lib) => {
  const { Missing, hasTarget, lineText, offeredCommands } = lib;

  function run(io, args) {
    const { inputs } = takeInputs(args);
    if (inputs !== undefined && !hasTarget(path.resolve(io.cwd, inputs))) {
      io.print([], 'No module offers check commands: the run has no target.');
      return 0;
    }
    const top = git.top(Missing, io.cwd, io.env);
    const got = repositorySettings.read({ inputs, top, env: io.env });
    if (got.problem) throw new Missing(got.problem, got.more);
    const { lines, findings } = offeredCommands({ plugin: io.plugin, env: io.env, top,
      settings: got.settings });
    if (findings.length) {
      io.print(findings, null);
      return 1;
    }
    if (!lines.length) {
      io.print([], 'No module offers check commands.');
      return 0;
    }
    io.out.write(`${lines.map(lineText).join('\n')}\n`);
    return 0;
  }

  return {
    commands: {
      usage: ['commands [--inputs <path>]'],
      args: (io, flag, rest) => {
        const args = flag === undefined ? [] : [flag, ...rest];
        const { inputs, rest: other } = takeInputs(args);
        if (inputs === null) return INPUTS_USAGE;
        return other.length ? 'Give commands no argument but --inputs <path>.' : null;
      },
      run: (io, flag, rest) => run(io, flag === undefined ? [] : [flag, ...rest]),
    },
  };
};
