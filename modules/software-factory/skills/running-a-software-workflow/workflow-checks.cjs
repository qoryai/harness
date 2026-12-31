#!/usr/bin/env node
// The checks of the documents of a software workflow, which the checks script of
// running-a-workflow loads from every skill folder with this file, as its lib/registry.cjs
// lists: the types proposal, spec, acceptance-criteria, decision-record and demo-scenarios;
// the types of Build and Verify, which BUILD_AND_VERIFY lists, with the JSON Schemas of
// schemas/, which process.yaml also contains for Qory Apiary, but for the standard types
// acceptance-criteria and verification, which it lists by name alone; the rules of the build
// ledger, in lib/ledger.cjs, which the verbs step and resume of the checks script apply; and
// the answer point and the check at the end for a criterion that an agent of Build cannot
// meet, in lib/blocked-criterion.cjs.
//
//   workflow-checks.cjs push <type> [--inputs <file>] <file>...   the form that `qory
//                                                                 artifact push` runs
//   workflow-checks.cjs scope --plan --base <commit> --artifacts <folder>
//                                         the scope check of build-plan in scope_checks
//
// runs `checks.cjs push` or `checks.cjs scope` of running-a-workflow, beside this skill's
// folder or in the module core beside this module, with the same arguments, --inputs and
// the path of the run's inputs.json included. Any other verb exits 2. With --base, scope runs
// the checks that freeze runs on the commits since the base, by the same code: the scan of
// their files, names, messages and headers for keys and repositories (verbs/scope.cjs).
//
// check proposal counts the words of proposal.md with the reason of each decided question:
// in questions.json at the top of the artifact folder, else in the newest questions version.
// When questions.json at the top cannot be read, check proposal counts proposal.md alone,
// and check questions reports that file. push proposal counts proposal.md alone, because
// qory gives that check no questions, and the run pushes its questions after the proposal.
// The reviewers are proposal-reviewer for proposal, the agent of the role spec-review
// (spec-reviewer unless roles.json binds another) for spec and acceptance-criteria,
// decision-reviewer for decision-record and scenario-reviewer for demo-scenarios.
//
// It also adds the verbs of the check runners, which running-checks (SKILL.md) lists: run,
// scope, freeze, diff, probe, prove and preflight, each in verbs/, the verb revert-attempt, which
// commits the tree of the commit where the work branch was cut, the verb report-build,
// which writes build-report.md and the outbox file of the pull request, the verb matrix,
// which writes the draft verification.json of Verify from records, and the verb demo, which
// checks that the harness has a demo surface and builds a demo script from the
// actions of the demo author, the verb film, which stores the film of the demo scenarios,
// their demo evidence and the pictures of pages, the verb changes, which lists the criteria that
// changed since the newest acceptance lock and writes .qory/build/changes.json, the verb files,
// which writes .reports/changed-files.json, the list of the changed files of the work branch
// that the walkthrough writer reads, the verb feedback, which prints the notes that no
// run sorted and the points that have not ended, and checks a draft that changes the criteria or
// the scenarios for the points of one source, and the verb screens, which lists the screen files
// of a change or of a draft build plan that no demo criterion covers. It adds the lister tree,
// the files that git tracks in the working folder, which the verb notes --tree of core reads.
//
// The verb commands prints the check commands that the composed modules offer for the checkout,
// which plan-implementation gives the code explorer and the build planner. The verb command runs a
// change command that a module offers, such as the one that adds a package, for the developer
// and the debugger (verbs/command.cjs). The verb stage-ids prints the stages that
// analyze-feedback picks the start of the work from (verbs/stage-ids.cjs), and the verb
// shape-proposal prints what a run of Shape does with the proposal (verbs/shape-proposal.cjs).
// The verb paths runs the git commands whose exit other than 0 is a result, such as git grep
// that finds no conflict marker, and exits 0 with that result (verbs/paths.cjs).
// The verb logs prints the work item without the logs of the failed checks, which it writes to
// files for fix-failed-checks (verbs/logs.cjs).
// The verb look-at puts the sentences on what a person looks at before they accept the work
// into the draft verification.json (verbs/look-at.cjs). The verb evidence prints the paths of
// the demo evidence and of the pictures of the checks for the verification reviewer
// (verbs/evidence.cjs). The verb pictures prints the folder with the current pictures of the
// changed pages, and the pages that have none (verbs/pictures.cjs). The verb left-out prints the
// parts that the steps of Build left out (verbs/left-out.cjs). The verb undo finds a merged commit,
// fetches the history that it needs, and checks or writes its reverse (verbs/undo.cjs). The verb
// change-checks waits until the checks of the change request ended and prints their result for
// criteria-checker (verbs/change-checks.cjs).
//
// With the verb built, a review session of Build checks whether the last implement-plan
// session of the run built nothing, and then records changes-requested with one point. With
// the verb go-back, it checks whether that session, a screen file of the change or a finding on
// a locked check needs work of an earlier workflow, and then records changes-requested with
// go_back points. On the fast track, it does so for a locked check that a developer found wrong.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const runLists = require('./lib/run-lists.cjs');
const secrets = require('./lib/secrets.cjs');

// The types of Build and Verify, each in types/<type>.cjs.
const BUILD_AND_VERIFY = [
  'pull-request', 'build-plan', 'build-report', 'build-ledger', 'acceptance-lock', 'demo-script',
  'demo-evidence', 'demo-video', 'screenshot', 'verification', 'walkthrough',
];

// The point of the end check for an inputs.json or a qory.key_shapes that cannot be used, when
// the run ends with it.
const KEY_SHAPES_POINT = 'The run could not check its changes for keys, because its list of ' +
  'key patterns is missing or broken.';

// The prefixes of the ids of items of a software factory, such as ac of ac-3, which the
// checks of a point and a question read.
const IDS = ['ac', 'd', 'step', 'scenario', 'decision'];

// The kinds of the source of a finding of a software factory that Qory Apiary keeps besides
// those of core, each with its label, the word that a line shows before the name of the
// source, such as criterion ac-3.
const FINDING_KINDS = { criterion: 'criterion', scenario: 'scenario' };

// The reviewers of the outputs that only some workflows review, or that no check here
// reads, such as the mockup. The shape reviewer reviews the outputs of Shape together, before
// the verdict passed.
const REVIEWS = [
  { type: 'mockup', words: 'mockup', reviewer: ['mockup-reviewer'] },
  { type: 'verdict', words: 'outputs', plural: true, reviewer: ['shape-reviewer'] },
  { type: 'build-plan', words: 'build plan', reviewer: ['plan-reviewer'] },
  { type: 'acceptance-lock', words: 'acceptance checks', plural: true,
    reviewer: ['check-reviewer'] },
  { type: 'demo-script', words: 'demo script', reviewer: ['check-reviewer'] },
  // The demo reviewer reads the pictures that demo run left (verbs/demo.cjs).
  { type: 'demo-script', words: 'demo script', reviewer: ['demo-reviewer'],
    when: (root, name) => fs.existsSync(path.join(root, '.demo', `${name}-frames`)) },
  { type: 'demo-video', words: 'demo video', reviewer: ['demo-reviewer'] },
  { type: 'walkthrough', words: 'walkthrough', reviewer: ['walkthrough-reviewer'] },
];

// workflowChecks returns the types and ledger of this skill. core is the library of the
// checks script that loads this file.
function workflowChecks(core) {
  // A stop of secretValues exits 3, as a Missing of the verbs does.
  secrets.stopWith(core.Missing);
  const lib = { ...core, ...require('./lib/documents.cjs')(core) };
  Object.assign(lib, require('./lib/extensions.cjs')(lib));
  Object.assign(lib, require('./lib/short-path.cjs')(lib));
  Object.assign(lib, require('./lib/proof.cjs')(lib));
  Object.assign(lib, require('./lib/submission-text.cjs')(lib));
  Object.assign(lib, require('./lib/report-build.cjs')(lib));
  Object.assign(lib, require('./lib/work-item-notes.cjs')(lib));
  const spec = require('./types/spec.cjs')(lib);
  Object.assign(lib, { criteria: spec.criteria, criterionMap: spec.criterionMap,
    criterionItems: spec.items, itemIds: IDS });
  const scenarios = require('./types/demo-scenarios.cjs')(lib);
  Object.assign(lib, { scenarios: scenarios.scenarios, stepRows: scenarios.stepRows,
    mockupScreens: scenarios.mockupScreens });
  Object.assign(lib, require('./lib/check-commands.cjs')(lib));
  Object.assign(lib, require('./lib/build.cjs')(lib));
  Object.assign(lib, require('./lib/demo-evidence.cjs')(lib));
  Object.assign(lib, require('./lib/criteria-limit.cjs')(lib));
  Object.assign(lib, require('./lib/plan.cjs')(lib));
  Object.assign(lib, require('./lib/demo-script.cjs')(lib));
  Object.assign(lib, require('./lib/feedback.cjs')(lib));
  Object.assign(lib, require('./lib/amended.cjs')(lib));
  const blocked = require('./lib/blocked-criterion.cjs')(lib);
  const demoDue = require('./lib/demo-due.cjs')(lib);
  const addedDue = require('./lib/added-due.cjs')(lib);
  Object.assign(lib, { blockedCriteria: blocked.blockedCriteria });
  const acQuestion = require('./lib/ac-question.cjs')(lib);
  const uncommitted = require('./lib/uncommitted.cjs')(lib).end;
  const feedback = require('./types/feedback.cjs')(lib);
  const preflight = require('./lib/preflight.cjs')(lib);
  // bind binds to env, the env object of a verb, the harness home that pluginHome of core finds
  // from plugin, the plugin folder of the verb, or none, as lib/run-lists.cjs reads the lists
  // of the run from that home. It binds nothing without both, and a read of the lists then
  // throws. withIo binds io.env for fn, a function that takes io first: each entry point that
  // can read the lists, the verbs, the end check, the reader of inputs.json, the ledger and the
  // preflight, starts with it. The checks of the types bind the env of their context, each
  // function of a lock binds the io.env of the io among its arguments (ioOf), and the lister of
  // the files binds the env that it takes.
  const bind = (env, plugin) => {
    if (env !== null && typeof env === 'object' && typeof plugin === 'string') {
      runLists.bindHome(env, core.pluginHome(plugin));
    }
  };
  const withIo = (fn) => (io, ...rest) => {
    if (io) bind(io.env, io.plugin);
    return fn(io, ...rest);
  };
  // wrapped returns a copy of def with the functions of names wrapped by wrap. It copies the
  // members by their descriptors, so that a getter, such as maxBytes, stays a getter that reads
  // its file only when a check asks for it.
  const wrapped = (def, names, wrap) => {
    const copy = Object.defineProperties({}, Object.getOwnPropertyDescriptors(def));
    for (const name of names) {
      if (typeof def[name] === 'function') copy[name] = wrap(def[name]);
    }
    return copy;
  };
  // ioOf returns the io of a verb among args, the arguments of a function of a lock: an
  // argument with env and plugin, or the member io of one, as writable takes it; else null.
  const ioOf = (args) => args.map((one) => (one && one.io) || one).find((one) => one !== null &&
    typeof one === 'object' && one.env !== null && typeof one.env === 'object' &&
    typeof one.plugin === 'string') || null;
  // A check of a type binds the env of its context, the io.env of the verb that checks. Each
  // function of a lock that takes the io of a verb, such as fill, record, verify, gate and
  // source, binds its io.env, with which it reads the build plan and the inputs of the run.
  const withContext = (def) => {
    const copy = wrapped(def, ['check'], (check) => (run, files) => {
      bind(run.context.env, run.context.plugin);
      return check(run, files);
    });
    if (def.lock) {
      copy.lock = wrapped(def.lock, Object.keys(def.lock), (hook) => (...args) => {
        const io = ioOf(args);
        if (io) bind(io.env, io.plugin);
        return hook(...args);
      });
    }
    return copy;
  };
  const verbs = {
    ...require('./verbs/run.cjs')(lib), ...require('./verbs/scope.cjs')(lib),
    ...require('./verbs/diff.cjs')(lib), ...require('./verbs/probe.cjs')(lib),
    ...require('./verbs/prove.cjs')(lib), ...require('./verbs/preflight.cjs')(lib),
    ...require('./verbs/report-build.cjs')(lib), ...require('./verbs/matrix.cjs')(lib),
    ...require('./verbs/demo.cjs')(lib), ...require('./verbs/film.cjs')(lib),
    ...require('./verbs/changes.cjs')(lib), ...require('./verbs/files.cjs')(lib),
    ...require('./verbs/feedback.cjs')(lib), ...require('./verbs/screens.cjs')(lib),
    ...require('./verbs/revert-attempt.cjs')(lib), ...require('./verbs/built.cjs')(lib),
    ...require('./verbs/commands.cjs')(lib), ...require('./verbs/command.cjs')(lib),
    ...require('./verbs/stage-ids.cjs')(lib), ...require('./verbs/shape-proposal.cjs')(lib),
    ...require('./verbs/paths.cjs')(lib), ...require('./verbs/look-at.cjs')(lib),
    ...require('./verbs/logs.cjs')(lib), ...require('./verbs/evidence.cjs')(lib),
    ...require('./verbs/pictures.cjs')(lib), ...require('./verbs/left-out.cjs')(lib),
    ...require('./verbs/undo.cjs')(lib), ...require('./verbs/change-checks.cjs')(lib),
  };
  const ledger = require('./lib/ledger.cjs')(lib);
  const trackedFiles = require('./lib/tracked-files.cjs')(lib);
  // keyShapesEnd returns the result of the end check for a qory.key_shapes of inputs.json whose
  // file cannot be used, as scanValues of lib/secrets.cjs finds it, or none.
  const keyShapesEnd = (io) => {
    const { problem } = secrets.scanValues(io.env);
    return problem ? [{ line: problem.join('\n'), point: KEY_SHAPES_POINT }] : [];
  };
  return {
    // The verbs, whose args and run each read the lists with io.env.
    verbs: Object.fromEntries(Object.entries(verbs).map(([name, def]) => [name,
      wrapped(def, ['args', 'run'], withIo)])),
    types: [
      require('./types/proposal.cjs')(lib),
      ...spec.types,
      require('./types/decision-record.cjs')(lib),
      scenarios.type,
      ...BUILD_AND_VERIFY.map((type) => require(`./types/${type}.cjs`)(lib)),
      feedback.type,
    ].map(withContext),
    reviews: REVIEWS,
    finding_kinds: FINDING_KINDS,
    // analyze-request runs in a loop: a draft or a report that still fails at the end is work
    // of the agents, which the next round does again, and a member sees it only after the last
    // round. No loop runs resolve-conflicts, analyze-feedback or fix-failed-checks, so their
    // sessions escalate there with their line under unfinished.
    ends_without_verdict: ['analyze-request'],
    // Qory Apiary leaves Explore's loop once the take in has a proposal, so no round follows
    // an Explore run of a work item that has one.
    loop_ends_with: { 'analyze-request': 'proposal' },
    // What each workflow could not finish, in one line for a member. When the third failed end
    // check has no point for a member, the session recorded no verdict, its workflow judges,
    // no round follows and no outbox folder takes fault.json, the run escalates with this line
    // as its one point; a review session then stops the run. analyze-feedback writes it itself
    // when its drafts fail their checks.
    unfinished: {
      'analyze-request': 'The proposal could not be written.',
      'write-requirements': 'The spec could not be written.',
      'record-technical-decisions': 'The technical decisions could not be written.',
      'draw-mockups': 'The mockup could not be made.',
      'write-demo-scenarios': 'The demo scenarios could not be written.',
      'write-specification': 'The Shape stage could not be finished.',
      'resolve-conflicts': 'The conflicts could not be resolved.',
      'analyze-feedback': 'The feedback could not be sorted.',
      'fix-failed-checks': 'The failed checks could not be fixed.',
      'plan-implementation': 'The plan could not be finished.',
      'write-acceptance-checks': 'The acceptance checks could not be written.',
      'implement-plan': 'The change could not be built.',
      'review-implementation': 'The change could not be reviewed.',
      'implement-fast-track': 'The change could not be made.',
      'review-fast-track': 'The change could not be reviewed.',
      'verify-implementation': 'The change could not be verified.',
      'review-verification': 'The verification could not be reviewed.',
      'record-demos': 'The demos could not be filmed.',
    },
    // The workflows whose session commits in any stage, whatever outputs its stage has: the
    // end check looks for changes outside a commit in each of their sessions
    // (lib/uncommitted.cjs).
    writes_in_any_stage: ['resolve-conflicts', 'fix-failed-checks'],
    // The workflows that build none of the points of a verdict of Build before theirs.
    keeps_points: ['analyze-feedback', 'resolve-conflicts', 'fix-failed-checks'],
    // The rules of the ledger, which the verbs step and resume of core call with io first, but
    // check, which takes the rows, and folder, which takes a name.
    ledger: wrapped(ledger, Object.keys(ledger).filter((name) => name !== 'check' &&
      name !== 'folder'), withIo),
    // The state of the result of the full suite, which findings round reads.
    suite: require('./lib/suite.cjs'),
    // The reader of a workflow hook's program, which the verb hooks runs.
    hook_program: withIo(require('./lib/hook-program.cjs')(lib)),
    // The files that git tracks in the working folder and in each other folder of the run,
    // which notes --tree reads. It binds env to the home of plugin, the plugin folder of the
    // verb, since a git call that fails shows its error line with the key shapes of the run.
    tree: (cwd, env, plugin) => {
      bind(env, plugin);
      return trackedFiles(cwd, env, plugin);
    },
    // The checks at the end of a session that writes commits: no change outside a commit, no
    // Blocked: line on a criterion or an answer without points.json, in a session of
    // plan-implementation no demo scenario that is due (lib/demo-due.cjs) and no criterion that
    // a point added with no record (lib/added-due.cjs), and in every session, no inputs.json or
    // qory.key_shapes that cannot be used, since then no scan for keys can run. With that
    // finding, the check of the changes outside a commit does not run: it shows their paths
    // only with the key shapes of the deployment.
    // The reader of inputs.json of the harness home, which runId of core calls first: for a
    // file that the reader of the run's lists cannot read, every verb prints its lines.
    inputs: withIo((io) => runLists.homeProblem(io.env)),
    end: withIo((io) => {
      const keys = keyShapesEnd(io);
      return [...(keys.length ? [] : uncommitted(io)), ...blocked.end(io),
        ...demoDue.end(io), ...addedDue.end(io), ...keys];
    }),
    // The records of a change that the questions lack, which check questions finds before the
    // review and the end check finds again.
    questions_due: withIo(blocked.due),
    // The readers of the items of a type, which the check of an about of a question reads:
    // the criterion ids of the acceptance criteria, and the point ids of the feedback.
    items: [spec.items, feedback.items],
    // The rule for the question about a criterion that cannot be met, the rule for the
    // question about a screen change that no criterion plans a demo for, and the rule for the
    // question of a point of feedback.
    questionRules: [acQuestion, require('./lib/screen-question.cjs')(lib),
      ...require('./lib/feedback-question.cjs')(lib)],
    // The kinds of a record of a change (lib/change-records.cjs of core), each about the id of
    // a criterion of the acceptance criteria: a changed criterion, the changed check of a
    // criterion, and a criterion that the start commit already meets, with fixed words and
    // its own second option. The words of every kind are here. A kind with rechecks is about
    // a check: a member's pick of its second option makes the check of its criterion a cause
    // of the run of write-acceptance-checks (lib/rewrites.cjs, feedbackCauses).
    changeKinds: require('./change-kinds.json'),
    // The proof of the fast track, for a test that gives it the folder of the parsers, and
    // plugin, the plugin folder whose home it binds to env.
    proof: {
      prove: (given) => {
        bind(given.env, given.plugin);
        return lib.prove(given);
      },
      trackLists: lib.trackLists,
    },
    // The checks of the preflight, for a test that gives it the parts to check.
    preflight: wrapped(preflight, ['preflight', 'runScript', 'serveOf'], withIo),
  };
}

// checksScript returns the path of checks.cjs of running-a-workflow, for the path that
// started this script: <folder>/running-a-software-workflow/workflow-checks.cjs, where
// <folder> is the skills folder of a runtime, or modules/<module>/skills of the harness home.
function checksScript(script) {
  const skills = path.dirname(path.dirname(path.resolve(script)));
  const places = [
    path.join(skills, 'running-a-workflow', 'checks.cjs'),
    path.join(skills, '..', '..', 'core', 'skills', 'running-a-workflow', 'checks.cjs'),
  ];
  return places.find((place) => fs.existsSync(place)) || places[0];
}

// Before the push below, because the checks script loads this file again by its path.
module.exports = workflowChecks;

if (require.main === module) {
  const argv = process.argv.slice(2);
  try {
    const script = checksScript(process.argv[1]);
    if (argv[0] !== 'push' && argv[0] !== 'scope') {
      process.stderr.write('Give push <type> <file>... or scope --plan: workflow-checks.cjs ' +
        'runs only push and scope.\n');
      process.exitCode = 2;
    } else if (!fs.existsSync(script)) {
      process.stderr.write("Add running-a-workflow to the stack's core skills.\nThe check " +
        `runs ${script}, which does not exist.\n`);
      process.exitCode = 3;
    } else {
      process.exitCode = require(script).main(argv);
    }
  } catch (error) {
    process.stderr.write(`${error.stack}\n`);
    process.exitCode = 3;
  }
}

