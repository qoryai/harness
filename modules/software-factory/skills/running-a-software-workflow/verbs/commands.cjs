// commands: the check commands that the composed modules offer for this checkout, as
// lib/check-commands.cjs reads them.
//
//   commands [--inputs <path> [--only-with-target]]
//       prints one line per kind that a module offers a command for, and for targeted one
//       per module, `<kind> | <command> | <test files> | <result file> | <format> | module:
//       <name>`, with `App address: <url>` after the line of serve. With no line, it prints
//       "No module offers check commands.". It exits 1 when qory.yaml leaves the module of a
//       kind open: two modules offer the kind and qory.yaml picks neither, it picks a module
//       that offers no command for the kind, or it picks one for a kind that no module
//       offers. For targeted, two modules leave it open only when a tracked file matches the
//       tests of both. It then prints the lines of the other
//       kinds first, and the findings after them. With --only-with-target, a run whose
//       inputs.json has no target reads no checkout, and the verb prints "No module offers
//       check commands: the run has no target.". Without it, the verb reads the checkout in
//       every run.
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

// The flag of a caller whose run may have no target, and then has no checkout to read.
const ONLY_WITH_TARGET = '--only-with-target';

module.exports = (lib) => {
  const { Missing, hasTarget, lineText, offeredCommands } = lib;

  function run(io, args) {
    const { inputs } = takeInputs(args.filter((arg) => arg !== ONLY_WITH_TARGET));
    if (args.includes(ONLY_WITH_TARGET) && !hasTarget(path.resolve(io.cwd, inputs))) {
      io.print([], 'No module offers check commands: the run has no target.');
      return 0;
    }
    const top = git.top(Missing, io.cwd, io.env);
    const got = repositorySettings.read({ inputs, top, env: io.env });
    if (got.problem) throw new Missing(got.problem, got.more);
    const { lines, findings } = offeredCommands({ plugin: io.plugin, env: io.env, top,
      settings: got.settings });
    if (findings.length) {
      if (lines.length) io.out.write(`${lines.map(lineText).join('\n')}\n`);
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
      usage: [`commands [--inputs <path> [${ONLY_WITH_TARGET}]]`],
      args: (io, flag, rest) => {
        const args = flag === undefined ? [] : [flag, ...rest];
        const only = args.filter((arg) => arg === ONLY_WITH_TARGET).length;
        const { inputs, rest: other } = takeInputs(args.filter((arg) => arg !== ONLY_WITH_TARGET));
        if (inputs === null) return INPUTS_USAGE;
        if (other.length || only > 1) {
          return `Give commands no argument but --inputs <path> and ${ONLY_WITH_TARGET}.`;
        }
        return only && inputs === undefined ? `Give ${ONLY_WITH_TARGET} with --inputs <path>.`
          : null;
      },
      run: (io, flag, rest) => run(io, flag === undefined ? [] : [flag, ...rest]),
    },
  };
};
