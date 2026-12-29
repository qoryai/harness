// prove: the proof of the fast track on the commits of the run (lib/proof.cjs), the one entry point
// that scope --plan, check and end call. It proves the working folder and each folder of the run
// that ## Track names (lib.proveTrack). The start commit is --base, a full commit id, when
// given, else qory.start_commits of the inputs.json that --inputs gives; with both, they must be
// the same commit. The proposal is the approved one in the folder of qory.start_artifacts, or
// of --artifacts, so that a proposal that an agent writes into the artifact folder of the
// session counts as none. The run is on the fast track only when the member track of the
// inputs.json of --inputs is fast-track and ## Track of the proposal has a kind; on the
// standard track, it proves nothing and exits 0. With findings it exits 1, but 0 when no commit
// lies since the start, with the first line "Commit the change of the fast track". When the
// proof is of the change since qory.branch_base, which an earlier run committed, the first line
// is "The branch already has the change.". For a kind with the member reverse, a passed proof
// prints, for each folder with such commits, the call that compares the change with the
// reverse. Without --inputs, the run is on the standard track; in a run, startOnly of
// lib/start.cjs stops such a call first.
'use strict';

const path = require('node:path');

const git = require('../lib/git.cjs');
const { ARTIFACTS_USAGE } = require('../lib/start.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

module.exports = (lib) => {
  const { Context, Missing, plural, quote } = lib;
  const starts = require('../lib/start.cjs')(lib);

  // options returns { inputs, artifacts, base } of the arguments, each undefined when it is not
  // given, or { problem }, the line of wrong arguments.
  function options(args) {
    const got = {};
    const names = { '--inputs': 'inputs', '--artifacts': 'artifacts', '--base': 'base' };
    const lines = { inputs: INPUTS_USAGE, artifacts: ARTIFACTS_USAGE,
      base: 'Give --base once, with the full id of the start commit.' };
    for (let at = 0; at < args.length; at += 2) {
      const name = names[args[at]];
      const value = args[at + 1];
      if (!name || got[name] !== undefined || typeof value !== 'string' || !value ||
        value.startsWith('-') || (name === 'base' && !git.COMMIT.test(value))) {
        return { problem: name ? lines[name]
          : 'Give prove only --inputs, --artifacts and --base, each once, with a value.' };
      }
      got[name] = value;
    }
    if (got.inputs === undefined && got.base === undefined) {
      return { problem: 'Give prove --inputs, or --base with --artifacts.' };
    }
    if (got.inputs === undefined && got.artifacts === undefined) {
      return { problem: 'Give prove --artifacts, the folder of the pulled proposal, when it ' +
        'has no --inputs.' };
    }
    return got;
  }

  // compareLines returns a line for each folder of the run with commits in ## Track of track
  // (undoneCommits): the call that compares its change with their reverse, as the shell takes
  // it, with the path inputs. It returns none for another kind.
  function compareLines(track, inputs) {
    if (!lib.kindIs(lib.TRACK_LISTS, track.kind, 'reverse')) return [];
    const word = /^[\w./-]+$/.test(inputs) ? inputs : `'${inputs.replaceAll("'", "'\\''")}'`;
    return [...lib.undoneCommits(track.change)].map(([name, ids]) => `Compare: undo ` +
      `${ids.join(' ')} --compare --inputs ${word}${name === '.' ? '' : ` --folder ${name}`}`);
  }

  function run(io, what, rest) {
    const given = options([what, ...rest].filter((one) => one !== undefined));
    starts.startOnly(io, given.inputs, 'prove');
    const start = starts.readStart(io.cwd, given.inputs, io.env);
    const planned = starts.planIo(io, given.artifacts, start);
    const folder = planned.artifacts[0];
    const context = new Context(folder, 'check', io.home, folder);
    context.plugin = io.plugin;
    context.inputs = given.inputs === undefined ? null : path.resolve(io.cwd, given.inputs);
    context.workingFolder = git.top(Missing, io.cwd, io.env);
    const track = lib.proposalTrack(context, start.track);
    if (!track) {
      throw new Missing('Pull the proposal, then run prove again.',
        ['The pulled artifacts have no approved proposal, so the kind of the change is ' +
          'unknown.']);
    }
    if (!track.fast) {
      // Without --inputs the run has no track: the line says so, so that no agent reads it as
      // a passed proof.
      io.print([], given.inputs === undefined
        ? 'Proved nothing: no --inputs, so the run is on the standard track.'
        : 'Proved nothing: the run is on the standard track.');
      return 0;
    }
    // Only the locks of the folder that qory pulled leave a check out: an agent can write
    // another folder.
    const done = lib.proveTrack({ cwd: io.cwd, env: io.env, caller: io, inputs: context.inputs,
      base: given.base, track: planned.pinned ? track : { ...track, locked: [] } });
    const first = done.already ? ['The branch already has the change.'] : [];
    if (!done.findings.length) {
      // print cuts a long line, and a call is of use only whole.
      const calls = compareLines(track, given.inputs);
      if (calls.length) io.out.write(`${[...first, ...calls].join('\n')}\n`);
      io.print(calls.length ? [] : first,
        `Passed: ${plural(done.count, 'changed path')} prove ${quote(track.kind)}.`);
      return 0;
    }
    io.print([...first, ...done.findings], `Checked ${plural(done.count, 'changed path')} ` +
      `against ${quote(track.kind)}: ${plural(done.findings.length, 'finding')}.`);
    // A run with no commit since the start is an answer: the session commits the change.
    return done.empty === true ? 0 : 1;
  }

  return {
    prove: {
      usage: ['prove --inputs <path> [--base <commit>] [--artifacts <folder>]'],
      args: (io, what, rest) => options([what, ...rest].filter((one) => one !== undefined))
        .problem || null,
      run,
    },
  };
};
