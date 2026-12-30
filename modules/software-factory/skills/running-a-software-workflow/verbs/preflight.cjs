// preflight: before the first demo of the app, the checks of lib/preflight.cjs on the dev
// container, which the replay program of the demo surface runs: its tool, such as a browser,
// the app that the serve command of the build plan starts at the address of its line "App
// address:", and the sign-in of the demo scripts. It reads the build
// plan from the folder of --artifacts, or of qory.start_artifacts in inputs.json, else from
// the artifact folder of the session, as run does. It reads the demo scripts from the
// artifact folder of the session, the store of the run, since the folder of the build plans
// holds only build plans, and the drafts .demo/<scenario>.json of that folder, which replace
// the pushed script of their scenario. It writes fault.json, when a missing part is a tool such
// as a browser and the inputs.json of --inputs has an outbox folder, else points.json, as also
// for a tool that a member's computer lacks, and .reports/preflight/serve.log to the artifact
// folder of the session. It exits 0 when each part is there, 1 with the fix of each missing part
// in fault.json, or a point run_again for each in points.json, and 3 when an input is missing or the
// runner of the app returns no result: then a line that starts with "Cause: " states the
// cause, in the words of the line that ends the run in running-checks/SKILL.md.
'use strict';

const path = require('node:path');

const { takeInputs, takeValue } = require('../lib/limits.cjs');
const { ARTIFACTS_USAGE } = require('../lib/start.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

module.exports = (lib) => {
  const { Missing, artifactFolder } = lib;
  const checks = require('../lib/preflight.cjs')(lib);

  // options returns { inputs, artifacts } of the arguments, each undefined when it is not
  // given, or { problem }, the line of wrong arguments.
  function options(args) {
    const { inputs, rest: other } = takeInputs(args);
    if (inputs === null) return { problem: INPUTS_USAGE };
    const { value: artifacts, rest } = takeValue(other, '--artifacts');
    if (artifacts === null) return { problem: ARTIFACTS_USAGE };
    if (rest.length) return { problem: 'Give preflight only --inputs and --artifacts.' };
    return { inputs, artifacts };
  }

  // withDrafts returns pushed with the script of each draft in the place of the pushed script of
  // its scenario, else after them, in the order of the scenarios.
  const withDrafts = (pushed, drafts) => [
    ...pushed.filter((one) => !drafts.some((draft) => draft.scenario === one.scenario)), ...drafts,
  ].sort((a, b) => Number(a.scenario.split('-')[1]) - Number(b.scenario.split('-')[1]));

  function run(io, given) {
    const serve = checks.serveOf(io, given, 'preflight');
    // A draft .demo/<scenario>.json that demo write built takes the place of the pushed script
    // of its scenario: the session runs the preflight before it pushes a script.
    const scripts = serve ? withDrafts(checks.demoScripts(artifactFolder(io), io),
      checks.withCause('a demo script breaks its format rules',
        () => lib.draftScripts(artifactFolder(io), io.plugin))) : [];
    if (serve && !scripts.length) {
      throw new Missing('Run `qory artifact pull demo-script`, then run preflight again.',
        ['The artifact folder has no demo script, and the build plan has a serve command.',
          'Cause: no demo script exists for the app.']);
    }
    // With no serve command, a harness with no demo surface has no tool to check.
    const surface = serve ? lib.surfaceOf(io.plugin, 'preflight')
      : io.plugin && lib.pluginHome(io.plugin) && lib.readDemoSurface(io.plugin, 'preflight');
    const done = checks.preflight(io, artifactFolder(io), { serve, scripts,
      replay: surface ? surface.replay : null,
      inputs: given.inputs && path.resolve(io.cwd, given.inputs) });
    io.print(done.findings, done.last);
    return done.status;
  }

  const argsOf = (what, rest) => [what, ...rest].filter((one) => one !== undefined);

  return {
    preflight: {
      usage: ['preflight [--inputs <path>] [--artifacts <folder>]'],
      args: (io, what, rest) => options(argsOf(what, rest)).problem || null,
      run: (io, what, rest) => run(io, options(argsOf(what, rest))),
    },
  };
};
