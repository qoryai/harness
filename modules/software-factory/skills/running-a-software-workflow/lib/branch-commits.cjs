// The rule for a checkout that can have Build's commits. In a later round of a workflow that
// branch-commits.json in this skill's folder lists, the checkout starts on the commits of
// Build, so a check that runs there runs code of the change before the lock exists. Under the
// rule, run targeted, run lint, run types, run build, run locked and probe run nothing off the
// base, nor do preflight, demo run and film, which start the serve command of the plan, and
// lock takes each new check with "not_run": "branch-commits" in place of failed_with: its first
// run is in Verify. Each stop sets alone: the input was read, so checks.cjs adds no line that
// says it could not be. A stop of a workflow that the list names sets expected too: the skill
// of that workflow says what to do on it, so run prints it and exits 0. No other workflow
// gets an expected stop, because its session reads exit 0 as a check that ran.
//
// The rule reads $QORY_HARNESS_HOME/inputs.json (lib/start.cjs, homeQory), and the build ledger
// that resume wrote, never git:
// - qory.workflow.name, the workflow of the session. The rule applies when the name is on the
//   list, and when qory.workflow has no name. With no qory.workflow, and outside a session
//   with that file, it does not apply.
// - qory.branch_base.commit, the commit where the work branch was cut from the target's
//   history, and qory.start_commits, the commit of each checkout at the start of the session.
// The session is on the base when its checkout's entry of start_commits, the one entry whose
// real path is the real path of the working folder, has the commit of branch_base. Anything
// else is off the base: no branch_base, no entry or two, or a value of the wrong kind. A run
// with no work branch, whose start_commits is [] and which has no branch_base, has no
// commits of Build, so the rule does not apply to it.
// A start commit that differs from the base counts as on the base when the build ledger has no
// step of Build: then the commits after the base are those of other steps, such as the commit
// of the changes that a failed step checks left, which qory makes after the session. The
// ledger is .reports/build-ledger.json of the artifact folder; resume removes it when the work
// item has no ledger, and its mark .reports/ledger.json shows that resume ran. Without the
// mark, or with a ledger that cannot be read, the session stays off the base.
// shortcut: git is not read, so any row of Build counts, also one whose commits a later revert
// or reset removed from the work branch. Two cases count as on the base with changed code in
// the checkout: a person's push to the work branch, which is accepted, and a Build session that
// changes files before its first step begin and stops, whose changes qory commits with no row
// of the ledger. Replace it when the ledger marks the pushed commits.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { isMap } = require('./repository-settings.cjs');
const { FULL } = require('./start.cjs');

// The workflows that the rule covers.
const WORKFLOWS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'branch-commits.json'),
  'utf8'));

// The kinds of ledger steps that are not Build's: plan writes the build plan, and checks the
// acceptance checks. A row of any other kind counts as Build's in every state: a failed or
// running row has no commit, but qory commits the changes that its step left.
const NOT_BUILD = ['plan', 'checks'];

// The value of not_run of a check that the rule kept from running.
const NOT_RUN = 'branch-commits';

// real returns the real path of file, or null when it does not exist.
function real(file) {
  try {
    return fs.realpathSync(file);
  } catch {
    return null;
  }
}

// applies reports whether the rule covers the session of qory, the member qory of inputs.json.
function applies(qory) {
  // The session of a qory that writes no qory.workflow: the rule does not apply. Return true
  // here to make an absent member mean that it applies.
  if (qory.workflow === undefined) return false;
  const name = isMap(qory.workflow) ? qory.workflow.name : undefined;
  return typeof name !== 'string' || WORKFLOWS.includes(name);
}

// stateOf returns null when the rule does not apply to qory, as homeQory returns it, else
// { onBase, start, base, named }: start is the commit of the entry of start_commits for the
// working folder cwd, and base the commit of branch_base, each null when it is missing or
// malformed, and named is true when qory.workflow has a name, which the list has. onBase is
// true when start is base, and when start differs from base and built(), which reads the build
// ledger only then, returns false.
// shortcut: the entry is found by the working folder, with no call of git, so a call from a
// folder below the top of the checkout is off the base; replace it when inputs.json marks the
// entry of the run's repository.
function stateOf(qory, cwd, built) {
  if (qory === null || !applies(qory)) return null;
  if (Array.isArray(qory.start_commits) && !qory.start_commits.length &&
    qory.branch_base === undefined) return null;
  const full = (commit) => (typeof commit === 'string' && FULL.test(commit) ? commit : null);
  const base = isMap(qory.branch_base) ? full(qory.branch_base.commit) : null;
  const top = real(cwd);
  const entries = top !== null && Array.isArray(qory.start_commits)
    ? qory.start_commits.filter((one) => isMap(one) && typeof one.path === 'string' &&
      path.isAbsolute(one.path) && real(one.path) === top) : [];
  const commits = [...new Set(entries.map((one) => one.commit))];
  const start = commits.length === 1 ? full(commits[0]) : null;
  const onBase = base !== null && start !== null && (start === base || !built());
  return { onBase, start, base,
    named: isMap(qory.workflow) && typeof qory.workflow.name === 'string' };
}

// offBase reports whether state, as stateOf returns it, stops the verbs of FIXES: the rule
// applies, and the session is off the base.
const offBase = (state) => state !== null && !state.onBase;

// cause returns the line on the commits of state, off the base.
const cause = (state) => {
  if (!state.start) {
    return 'inputs.json lists no start commit for the folder of this call, so the checkout can ' +
      'have Build\'s commits.';
  }
  const at = (commit) => (commit ? commit.slice(0, 12) : 'unknown');
  return `The start commit is ${at(state.start)}, and the commit where the work branch was cut ` +
    `is ${at(state.base)}: the checkout can have Build's commits.`;
};

// The fix of each verb that stops off the base.
const WRITE = 'Write each check with "not_run": "branch-commits", and run none: Verify runs ' +
  'each check first.';
const FIXES = {
  'run targeted': WRITE,
  probe: WRITE,
  'run locked': 'Run no check on this checkout: Verify runs the locked checks first.',
  ...Object.fromEntries(['lint', 'types', 'build'].map((kind) => [`run ${kind}`,
    `Run no ${kind} on this checkout: Verify runs the locked checks first.`])),
  ...Object.fromEntries(['preflight', 'demo run', 'film', 'film pages'].map((verb) => [verb,
    `Run no ${verb} on this checkout: Verify runs the locked checks first.`])),
};

// UNNAMED returns the fix of verb in Verify, whose inputs.json has qory.step_results, when the
// rule applies only because qory.workflow has no name: a qory that writes the name of the
// workflow takes Verify out of the rule.
const UNNAMED = (verb) => 'Run Verify on a qory that sets qory.workflow.name: the rule for ' +
  `Build's commits stops ${verb}.`;

module.exports = (lib) => {
  const { Missing } = lib;
  const starts = require('./start.cjs')(lib);

  // built returns whether the build ledger of the session of io can have a step of Build: a
  // row of a kind that NOT_BUILD does not list, no mark of resume, or a ledger or artifact
  // folder that cannot be read.
  function built(io) {
    try {
      const root = lib.artifactFolder(io);
      if (!fs.existsSync(path.join(root, '.reports', 'ledger.json'))) return true;
      const ledger = lib.readLedger(root);
      return ledger !== null && ledger.steps.some((row) => !NOT_BUILD.includes(row.kind));
    } catch (error) {
      if (error instanceof Missing) return true;
      throw error;
    }
  }

  // branchState returns the state of stateOf for the session of io, with the inputs.json of
  // the harness home read for verb.
  const branchState = (io, verb) => stateOf(starts.homeQory(io, verb), io.cwd, () => built(io));

  // stopOff throws the Missing of verb, a key of FIXES, with alone set, when the rule applies
  // to the session of io and the session is off the base. expected is true when the list has
  // the name of the workflow, and false when the workflow has no name. A session whose inputs.json has
  // qory.step_results under a workflow with no name gets UNNAMED, with verb in it: film,
  // preflight, demo run and each kind of run reach the stop there, since such a session is
  // no review session.
  function stopOff(io, verb) {
    const qory = starts.homeQory(io, verb);
    const state = stateOf(qory, io.cwd, () => built(io));
    if (!offBase(state)) return;
    const fix = !state.named && qory.step_results !== undefined ? UNNAMED(verb)
      : FIXES[verb];
    const error = new Missing(fix, [cause(state)]);
    error.alone = true;
    error.expected = state.named;
    throw error;
  }

  return { branchState, offBase, stopOff, branchCause: cause, NOT_RUN };
};

module.exports.WORKFLOWS = WORKFLOWS;
