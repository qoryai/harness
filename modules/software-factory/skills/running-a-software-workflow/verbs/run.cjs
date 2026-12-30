// run: the targeted checks, with the commands that the newest pulled build plan lists, the
// fast checks, lint, types and build, with the command that the repository's qory.yaml sets
// (commands of lib/repository-settings.cjs), and the locked checks, with the commands of the
// acceptance lock that counts. On the fast track, and in a run with no build plan, run targeted
// runs the test command of qory.yaml. The build plan is the one of the folder of --artifacts, or
// of qory.start_artifacts in inputs.json, else of the artifact folder of the session
// (lib/start.cjs). In a run, whose inputs.json in the harness home has qory.run_id, every kind
// but locked reads only qory.start_artifacts: with no --inputs, run exits 3 (startOnly), and an
// empty start_artifacts, a run with no store, reads the artifact folder of the session. The
// records go to the artifact
// folder of the session. See running-checks (SKILL.md) for when a session and an agent run
// each kind. In a session with a Docker daemon (docker: true), with a serve row and an App
// address in the build plan, run targeted and run locked start the app for the checks, or use
// the one that answers at the address, and give each check QORY_APP_ADDRESS (withApp); in
// Verify, qory starts it before the session. Before the first check of a session, every kind
// runs qory.install once (installOnce), and before the first check that runs the project's
// tests, run targeted and run locked then run the commands of qory.fetch once (prepareOnce).
// With --folder <name>, which needs --inputs, run targeted, lint, types and build run in the
// checkout of the folder of that name in qory.change_requests of inputs.json (namedFolder of
// lib/start.cjs), with the rows of ## Commands in <name> of the build plan, or the commands of
// the folder's entry, and its limits, and the record has the name as folder. run locked takes
// no --folder.
//
// With --row <n>, run targeted runs only the n-th targeted row of that table, counted from 1,
// as with no path. On the fast track the table is that of the approved proposal, as for a path.
// The record has n as row, the last line names it, and a line before it has the row's command.
//
// In fix-failed-checks, a path that no row of ## Commands matches runs with the row that a
// module offers for it, as the verb commands prints it (withOffered).
//
// With --start, run targeted, lint, types and build run the same command in a copy of the
// checkout at its start commit, outside the working folder, and remove the copy after
// (startCopy). The start commit is the base of the attempt's first row in the build ledger on
// the fast track, and the base of the folder's first row on another track (startOf). While
// qory's merge of the base is in progress (mergeOf), it is the head of the work branch before
// the merge, and in fix-failed-checks it is HEAD (fixing). In both, in a folder with no targeted
// command, or with no section of commands in the build plan, run targeted with no path runs the
// test command of qory.yaml. The copy has the entries of the checkout that git ignores, such as
// installed dependencies, but none under .qory. When run targeted is red or has no result there,
// it runs once more in a new copy without the ignored folders, after qory.install in it, so with
// the packages of that commit (installIn), and that result counts. The last line says red or
// green as for the checkout.
//
// run targeted compares each skipped test with the start commit, or in a session with no step
// and after a merge of the base with the base of the branch (skipBase): a test that is skipped
// there too is no red test, and a line names its file (skippedAtStart). A run in which every test
// is such a test has the state none, which is neither green nor red. Every skipped test stays red
// with --start, in the step checks, for lock (io.everySkip), and with none of these commits. In a
// step of Build, a comparison that gave no answer is not tried again, and the finding asks for
// the reason of each skip in the report, which the session reads (buildStep).
//
// With --failed <path>, once for each file whose tests a CI log names as failed, run targeted in
// fix-failed-checks compares its failed and skipped tests with the session's first call of the
// command (lib/red-before.cjs): one that was red there too, and that is in no such file and no
// locked check, does not make the call red. A line lists the files of those tests, and with no
// other red test the state is green. Elsewhere, and with no log, --failed changes nothing.
//
// In a Build session, a check that is green on the same state does not run again (reuse). It
// always runs with --start, with --second-run, in the step checks and for lock.
//
// After the commands of a call, with the install, the fetch and the app, guard of lib/put-back.cjs
// puts back the tracked files that they changed.
//
// run locked is an early warning in Build: it reads the lock from a store that the agent can
// change, as checks.cjs lock --verify does in Build. In Verify, qory runs each locked check in
// a step container before the session, and again in a copy with the unlisted files beside the
// checks as on their base commit, and writes the results to the folder of qory.step_results.
// There `run locked` judges the first results, and `run locked --second-run` the second
// (lib/second-run.cjs), and no check runs in the session. In a run, whose inputs.json in the
// harness home has qory.run_id (lib/start.cjs, runId), run locked reads the start of the run
// only from that file (homeStart), with or without --second-run, as it does in a review
// session with no run ID. QORY_RUN_ID counts for nothing. A session whose
// inputs.json has qory.review_session and no qory.step_results exits 3, and
// in a review session run targeted, lint, types and build exit 3. Under the rule of
// lib/branch-commits.cjs, every kind stops off the base, after the stops of a review session
// and before any command runs: it writes no record, and exits 0 with NOTHING_RAN as its last
// line in a workflow that the rule lists, which expects the stop, else 3.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const git = require('../lib/git.cjs');

const { limits, takeInputs, takeValue } = require('../lib/limits.cjs');
const { appStart } = require('../lib/runner.cjs');
const repositorySettings = require('../lib/repository-settings.cjs');
const runLists = require('../lib/run-lists.cjs');
const secrets = require('../lib/secrets.cjs');
const { ARTIFACTS_USAGE, FOLDER_NAME, FOLDERS } = require('../lib/start.cjs');

// The kinds that run takes, each with its key of command_limits_minutes. Each locked check
// gets the limit of the targeted checks, and the test command of the fast track that of FULL.
const KINDS = { targeted: 'targeted_checks', lint: 'fast_checks', types: 'fast_checks',
  build: 'fast_checks', locked: 'targeted_checks' };
const FULL = 'full_suite';
// The names of the markers of the install before the first check of the session (installOnce),
// and of the fetch before the first check that runs the project's tests (prepareOnce): see markOf.
const INSTALLED = 'installed';
const FETCHED = 'fetched';
// The socket of a Docker daemon where the docker command looks first, as qory's nested Docker
// gives it to a session of a workflow with docker: true, unless DOCKER_HOST names another
// unix:// path.
const DOCKER_SOCKET = '/var/run/docker.sock';
// The most time a probe of the socket takes.
const PROBE_MS = 5000;

// A criterion as the lock has it.
const { CRITERION_ID: CRITERION } = require('../lib/criterion.cjs');

// takeFlag returns { set, rest }: set is true for flag in args, null when it is there twice,
// else false, and rest the other arguments.
function takeFlag(args, flag) {
  const rest = args.filter((one) => one !== flag);
  const count = args.length - rest.length;
  return { set: count > 1 ? null : count === 1, rest };
}

// takeAgain returns { again, rest }: takeFlag of --second-run.
function takeAgain(args) {
  const { set, rest } = takeFlag(args, '--second-run');
  return { again: set, rest };
}

// takeAll returns { values, rest }: the argument after each flag in args, and the others.
function takeAll(args, flag) {
  const values = [];
  const rest = [];
  for (let at = 0; at < args.length; at += 1) {
    if (args[at] === flag) values.push(args[at += 1]);
    else rest.push(args[at]);
  }
  return { values, rest };
}

// The number of a targeted row of the table, from 1.
const ROW = /^[1-9][0-9]*$/;

// The line of an --inputs without a path, or given twice.
const INPUTS_USAGE = 'Give --inputs once, with the path of inputs.json from the prompt.';

// The last line of a stop that the workflow expects. It has neither "green" nor ": red", so no
// reader takes the exit 0 for a check that passed.
const NOTHING_RAN = 'Ran no check, so nothing passed or failed.';

// The fix and the cause of a call of run locked in Verify with no step results.
const NO_STEPS = ['Run Verify on a qory that runs the locked checks before the session.',
  '$QORY_HARNESS_HOME/inputs.json has no member qory.step_results, so the locked checks have ' +
  'no results.'];

// The folder of the further repositories of a run, below the working folder, and the folders
// below it that hold another repository: those and the folders of change requests.
const FURTHER = '.qory/repositories';
const HOMES = [FURTHER, FOLDERS];

// homesOf returns the folder of each repository of the listed files of lock other than the
// run's, below the working folder, by its name in the step manifest, as lockedFiles of the
// lock type gives both: a folder of a change request by its name, a further repository by
// its path.
const homesOf = (lock) => new Map(lock.files.filter((one) => one.name !== undefined)
  .map((one) => [one.name, one.folder]));

module.exports = (lib) => {
  const { Missing, cut, isObject, plural, quote, quoteBoth } = lib;
  const brief = lib.short;
  const runner = require('../lib/runner.cjs')(lib);
  const { newRecord, finish, resultLines } = require('../lib/records.cjs')(lib);
  const starts = require('../lib/start.cjs')(lib);
  const secondRuns = require('../lib/second-run.cjs')(lib);
  const branches = require('../lib/branch-commits.cjs')(lib);
  const rewrites = require('../lib/rewrites.cjs')(lib);
  const preflights = require('../lib/preflight.cjs')(lib);
  const locks = require('../lib/stored-locks.cjs')(lib);
  const putBack = require('../lib/put-back.cjs')(lib);
  const earlier = require('../lib/earlier-green.cjs')(lib);
  const { redBefore, testId } = require('../lib/red-before.cjs')(lib);

  // hasDaemon reports whether the session of env has a Docker daemon: whether its socket, the
  // unix:// path of DOCKER_HOST or DOCKER_SOCKET, takes a connection within PROBE_MS. Only a
  // session with one can start an app that runs in Docker; qory gives one only to a workflow
  // with docker: true, such as Implement plan, and none to Write acceptance checks (1273 (a)).
  function hasDaemon(env) {
    const host = String(env.DOCKER_HOST || '');
    const socket = host.startsWith('unix://') ? host.slice('unix://'.length) : DOCKER_SOCKET;
    if (!fs.existsSync(socket)) return false;
    return childProcess.spawnSync(process.execPath, ['-e', "require('node:net')" +
      ".connect(process.argv[1]).on('connect', () => process.exit(0))" +
      ".on('error', () => process.exit(1));", socket],
    { env: {}, stdio: 'ignore', timeout: PROBE_MS }).status === 0;
  }

  // appOf returns { command, url } of the app of the session of io for the checks: the command
  // of the serve row of ## Commands of plan, a build plan as readPlan returns it, and its App
  // address. It returns null for a plan with neither, and then probes no socket, and in a
  // session with no Docker daemon (hasDaemon).
  const appOf = (io, plan) => {
    const row = plan.address ? lib.oneRow(plan.commands, 'serve') : undefined;
    if (!row || !row.command || !hasDaemon(io.env)) return null;
    return { command: row.command, url: plan.address };
  };

  // withApp returns checks(env), the checks of verb that run the project's tests in project,
  // the top of their checkout, after prepareOnce, with the app of serve, { command, url } of
  // appOf, running for the checks: started in cwd within minutes for verb, as the preflight
  // starts it, or the app that already answers at url (appStarted of lib/preflight.cjs), and
  // stopped after. env is the environment of io with QORY_APP_ADDRESS, http://<host>:<port>/
  // of the App address, bound to the harness home of io.env (lib/run-lists.cjs). A check adds
  // its own paths to it. With no serve, env is that of io. An app that does not start exits 3
  // with its cause, and no check runs. full is the limit of the install, in minutes.
  function withApp(io, serve, cwd, minutes, verb, checks, project, full) {
    prepareOnce(io, project, minutes, verb, full);
    if (!serve) return checks(io.env);
    const log = path.join(lib.artifactFolder(io), '.reports', 'preflight', 'serve.log');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    const limitMs = Math.max(Math.min(minutes * (io.minuteMs || 60000),
      runner.capOf(io) - Date.now()), 1);
    const stop = preflights.appStarted(io, { ...serve, cwd, log }, limitMs, verb);
    try {
      const host = new URL(serve.url).hostname;
      const env = { ...io.env, QORY_APP_ADDRESS: `http://${host}:${lib.appPort(serve.url)}/` };
      runLists.bindHome(env, runLists.boundHome(io.env));
      return checks(env);
    } finally {
      stop();
    }
  }

  // installOnce runs qory.install of the inputs.json of the harness home of io, the install
  // command of qory.yaml, once per session: at the top of the checkout of io.cwd, before the
  // first check of verb, for at most minutes, the full-suite limit. It installs the packages
  // that the checks need, which the setup of the run installs in another container. The
  // marker INSTALLED (markOf) has the command that ran, so a session with a new HOME installs
  // again; with it, with an empty or absent qory.install, or outside a run, nothing runs. The
  // record is in .reports/runs/. A failed install exits 3 with its finding, and no check runs;
  // the call again runs the check.
  function installOnce(io, minutes, verb) {
    const qory = starts.homeQory(io, verb);
    if (!qory) return;
    const install = repositorySettings.installOf(qory);
    if (install.problem) throw new Missing(install.problem, install.more);
    runOnce(io, { kind: 'install', commands: install.install ? [install.install] : [],
      name: INSTALLED,
      cwd: () => git.top(Missing, io.cwd, io.env), minutes, verb });
  }

  // prepareOnce runs installOnce for at most full minutes, then each command of qory.fetch of
  // the inputs.json of the harness home of io in top, in order, until one fails, once per
  // session: before the first check of verb that runs the project's tests, each for at most
  // minutes. They fetch the binaries of a tool, such as its browsers, to HOME, which the setup
  // of the run does not share with the session. The marker FETCHED (markOf) has the commands
  // that ran, so a session with a new HOME fetches again; with it, or outside a run, nothing
  // runs. The record is in .reports/runs/. A failed fetch exits 3 with its finding, and no
  // check runs; the call again runs the check.
  function prepareOnce(io, top, minutes, verb, full) {
    const qory = starts.homeQory(io, verb);
    if (!qory) return;
    const got = repositorySettings.fetchOf(qory);
    if (got.problem) throw new Missing(got.problem, got.more);
    installOnce(io, full, verb);
    runOnce(io, { kind: 'fetch', commands: got.fetch,
      name: FETCHED, cwd: () => top, minutes, verb });
  }

  // markOf returns { file, place } of the marker name of the session: below HOME, where the fetch
  // writes the binaries and which each session of a machine has new, or on the computer of a
  // member, whose HOME stays, in the run's folder of the checkout, by the number of the session.
  // place is the words for the folder in the line of a failed write.
  function markOf(io, name) {
    const member = lib.memberRun(io);
    if (!member) {
      return { file: path.join(io.env.HOME || os.homedir(), '.cache', 'qory', `${name}.json`),
        place: 'HOME' };
    }
    return { file: path.join(git.top(Missing, io.cwd, io.env), '.qory', 'runs', member.run_id,
      `${name}-${member.session}.json`), place: 'the checkout' };
  }

  // runOnce runs each of commands of kind, install or fetch, before verb in the folder that
  // cwd returns, until one fails, as installOnce and prepareOnce say, unless the marker name
  // exists or there is no command. It writes the marker and the record of kind; a failed command
  // exits 3 with its finding.
  function runOnce(io, { kind, commands, name, cwd, minutes, verb }) {
    if (!commands.length) return;
    const marker = markOf(io, name);
    if (fs.existsSync(marker.file)) return;
    const folder = cwd();
    const record = newRecord(lib.artifactFolder(io));
    const ran = [];
    let findings = [];
    for (const command of commands) {
      const log = record.log(ran.length);
      const got = runner.fetch({ cwd: folder, when: `before ${verb}`, command, minutes, log, kind,
        env: io.env, minuteMs: io.minuteMs, cap: runner.capOf(io), proc: io.proc,
        memoryEvents: io.memoryEvents });
      ran.push({ command, exit: got.result.exit, signal: got.result.signal,
        timed_out: Boolean(got.result.timedOut),
        ...(got.result.oomKilled ? { oom_killed: true } : {}),
        seconds: Math.round((got.result.ms || 0) / 1000), log: path.basename(log) });
      if (got.findings.length) {
        findings = got.findings;
        break;
      }
    }
    const state = findings.length ? 'red' : 'green';
    lib.writeJson(marker.file, { commands: ran.map((one) => one.command), state }, marker.place);
    record.write({ verb: kind, before: verb, state, [kind]: ran,
      reasons: findings.flat(), logs: ran.map((one) => one.log),
      at: new Date().toISOString() });
    if (findings.length) {
      const error = new Missing(findings[0][0], findings[0].slice(1));
      error.alone = true;
      throw error;
    }
  }

  // stays reports whether a check left the checkout work with no changed file but the Result
  // files of plan, and none under .qory. A checkout that cannot be read is not such a one.
  function stays(io, work, plan) {
    try {
      const now = git.checkout(Missing, { ...io, cwd: work.top }, lib.runId);
      return !now.qory.length && !lib.changesOf(now, plan).length;
    } catch (error) {
      if (error instanceof Missing) return false;
      throw error;
    }
  }

  // reuse prints the lines of an earlier green run in place of the check of verb that would
  // write the record base in the checkout work, and returns true, or returns false when the
  // check must run (lib/earlier-green.cjs). It first runs prepare, the install and the fetch of
  // the session, whose records end the reuse. asked has the criteria of the locked checks.
  function reuse(io, verb, base, work, prepare, asked = []) {
    if (!base.clean || base.session === null || work.qory.length || io.everySkip ||
      checksRunning(io) || !earlier.inBuild(io, verb)) return false;
    prepare();
    const lines = earlier.greenLines(lib.artifactFolder(io), base, asked);
    if (!lines) return false;
    io.print([lines[0]], lines[1]);
    return true;
  }

  // filesOf returns the names of the copies of the Result files of checks, entries of a record.
  const filesOf = (checks) => checks.flatMap((one) => one.result_file || []);

  // rowLine returns the line of row, the targeted row number at, with its command and no secret
  // of io.
  const rowLine = (io, at, row) => `Row ${at}: ${brief(secrets.shown(row.command || 'none',
    secrets.secretValues(io.env)), 80)}`;

  // short returns the first 12 digits of a commit, or the words for none.
  const short = (commit) => (commit ? commit.slice(0, 12) : 'a checkout with no commit');

  // limitFindings returns the findings of a limit with a problem: each finding of the schema
  // alone, or the problem with its cause.
  const limitFindings = (limit) => (limit.listed ? [limit.problem, ...limit.more]
    : [[limit.problem, ...limit.more]]);

  function args(io, kind, paths) {
    if (!Object.hasOwn(KINDS, kind || '')) {
      return `Give run one kind of check: ${Object.keys(KINDS).join(', ')}.`;
    }
    if (kind === 'locked') {
      const bad = paths.find((one) => !CRITERION.test(one));
      return bad === undefined ? null : 'Give run locked criteria such as ac-1, or none.\n' +
        `${quote(secrets.shown(bad, secrets.secretValues(io.env)))} is not one.`;
    }
    if (kind !== 'targeted' && paths.length) {
      return `Give run ${kind} no path: only run targeted takes the paths of test files.`;
    }
    const bad = paths.find((one) => !lib.isTestPath(one));
    if (bad !== undefined) {
      return 'Give run targeted relative paths with no part . or .. and no - first.\n' +
        `${quote(secrets.shown(bad, secrets.secretValues(io.env)))} is not such a path.`;
    }
    return null;
  }

  // In a review session, whose inputs.json in the harness home or file of --inputs has the
  // object qory.review_session, in a run or not, no kind starts a
  // command from the checkout: targeted, lint, types and build exit 3, and run locked reads
  // the step results, from the home copy only.
  function run(io, kind, paths, given, artifacts, again = false, folder = undefined,
    atStart = false, number = undefined, failed = []) {
    if (!atStart) {
      return runIn(io, kind, paths, given, artifacts, again, folder, number, null, failed);
    }
    const copies = [];
    const copied = (...args) => copies[copies.push(startCopy(io, ...args)) - 1];
    try {
      return runIn(io, kind, paths, given, artifacts, again, folder, number,
        (here, read, name, merge) => {
          const commit = merge ? merge.draft
            : fixing(io, `run ${kind}`) ? here.commit : startOf(io, read, here, name);
          return { top: copied(here.top, commit), bare: () => copied(here.top, commit, true) };
        });
    } finally {
      removeCopies(io, copies, 'run --start');
    }
  }

  // removeCopies removes the copies of who. An error of the removal is one line, and an error of
  // the copy or the check stays.
  function removeCopies(io, copies, who) {
    for (const copy of copies) {
      const left = secondRuns.removeCopy(copy, who);
      if (left) io.err.write(`${left}\n`);
    }
  }

  // installOf returns qory.install of the inputs.json of the harness home of io, or '' for none
  // and for a folder of --folder, whose packages no session installs.
  function installOf(io, folder) {
    const qory = folder === undefined ? starts.homeQory(io, 'run targeted') : null;
    return (qory && repositorySettings.installOf(qory).install) || '';
  }

  // movedTo returns io for a command in copy, a copy of the checkout at top: each path of top at
  // the start of a variable, or of an entry of a list such as PATH, is the same path in copy, so
  // an install there changes nothing in the checkout. The variables of qory stay as they are.
  function movedTo(io, top, copy) {
    const moved = (one) => (one === top || one.startsWith(`${top}/`)
      ? copy + one.slice(top.length) : one);
    const env = Object.fromEntries(Object.entries(io.env).map(([name, value]) => [name,
      name.startsWith('QORY_') ? value : value.split(':').map(moved).join(':')]));
    runLists.bindHome(env, runLists.boundHome(io.env));
    return { ...io, env };
  }

  // installIn runs command, the install of the session, at the top of copy, a copy of the start
  // commit with no ignored folder, until deadline and never past the cap of the call. It returns
  // { entry, cause }: entry for the record, and cause the reason of an install that failed or ran
  // out of time, after which that commit gives no answer, else null.
  function installIn(io, { copy, command, minutes, deadline, record }) {
    const log = record.log('start-install');
    const got = runner.fetch({ cwd: copy, when: 'on the start commit', command, minutes, log,
      kind: 'install', env: io.env, minuteMs: io.minuteMs,
      cap: Math.min(deadline, runner.capOf(io)), proc: io.proc, memoryEvents: io.memoryEvents });
    const { exit, signal, timedOut, ms } = got.result;
    return { entry: { command: secrets.shown(command, secrets.secretValues(io.env)), exit, signal,
      timed_out: Boolean(timedOut), seconds: Math.round((ms || 0) / 1000),
      log: path.basename(log) },
    cause: got.state === 'green' ? null : timedOut
      ? 'It ran until the time limit of the check.' : got.findings[0].at(-1) };
  }

  // runIn runs the check of run. number is that of --row, or undefined. toStart is null, or with
  // --start a function of the checkout, the read of --inputs, the folder name and the merge of
  // mergeOf that returns { top, bare }: the copy at the start commit, and a function that returns
  // a new copy without the ignored folders. failed has the paths of --failed.
  function runIn(io, kind, paths, given, artifacts, again, folder, number, toStart,
    failed = []) {
    const member = starts.reviewOf(io, kind === 'locked' ? 'run locked' : `run ${kind}`);
    if (member && kind !== 'locked') throw starts.inReview(kind, member);
    const fromHome = kind === 'locked' && (starts.runId(io, 'run locked') || member);
    const read = fromHome ? null : starts.readStart(io.cwd, given, io.env);
    if (read && read.review && kind !== 'locked') throw starts.inReview(kind, read.review, true);
    // A review session with no step results ends on NO_STEPS before the rule: its run locked
    // reads no results, on the base or off it.
    if (member === 'review_session' && !starts.sessionOf(io, 'run locked').folder) {
      throw new Missing(NO_STEPS[0], [NO_STEPS[1]]);
    }
    try {
      branches.stopOff(io, `run ${kind}`);
    } catch (error) {
      if (!error.expected) throw error;
      io.print([[error.message, ...error.more].join('\n')], NOTHING_RAN);
      return 0;
    }
    // run locked in a run reads the home copy; any other kind reads the build plan of --inputs.
    if (!fromHome) starts.startOnly(io, given, `run ${kind}`);
    const home = fromHome || (read && read.review) ? starts.homeStart(io, given, artifacts)
      : null;
    const inputs = home ? home.inputs : given;
    const start = home ? home.start : read;
    if (home && home.steps.review && !home.steps.folder) {
      throw new Missing(NO_STEPS[0], [NO_STEPS[1]]);
    }
    const pinned = starts.planIo(io, artifacts, start);
    if (kind === 'locked') {
      return runLocked(io, pinned, paths, inputs, again && start, home && home.steps.folder);
    }
    // With --folder, the kind runs in the checkout of that folder, with the rows of
    // ## Commands in <name> or the commands of its entry, its limits and its start commit.
    const place = starts.namedFolder(io, given, folder, `run ${kind}`);
    const section = `## ${lib.commandsTitle(place.name)}`;
    // fit returns a finding whose first line names section, cut as folderLines cuts it.
    const fit = (text) => (section === '## Commands' ? text : lib.folderLines(text, section));
    const here = git.checkout(Missing, { ...io, cwd: place.cwd }, lib.runId);
    const merge = mergeOf(io, given, here, place);
    // While a merge of the base is in progress, and in fix-failed-checks, no push may lack a test.
    const tested = Boolean(merge) || fixing(io, `run ${kind}`);
    const own = lib.readPlan(pinned, { none: true, folder: place.name, bare: tested });
    const plan = kind === 'targeted' && paths.length && fixing(io, 'run targeted')
      ? withOffered(io, own, paths, { inputs, top: here.top, folder: place.folder }) : own;
    const copy = toStart && toStart(here, read, place.name, merge);
    const work = copy ? git.checkout(Missing, { ...io, cwd: copy.top }, lib.runId) : here;
    // run targeted takes each targeted row of its paths, and a fast kind the command of
    // qory.yaml. With no build plan, which readPlan also returns on the fast track, run
    // targeted takes the test command of qory.yaml, which covers each path; on the fast track
    // the paths of the checks of its criteria, and --row, run with the targeted rows of the
    // approved proposal's ## Commands. With tested set and no path, a folder with no targeted
    // command takes the test command too. In fix-failed-checks, a path that has no such row runs
    // with the row that a module offers for it (withOffered), with and without a build plan.
    const targeted = plan.commands.targeted || [];
    const full = kind === 'targeted' && (plan.none
      ? !((plan.fast || plan.offered) && (paths.length || number) && targeted.length)
      : tested && !paths.length && !number && !targeted.some((one) => one.command));
    if (full && paths.length && plan.fast) {
      throw new Missing('Give run targeted no path: the fast track runs only its full suite.',
        [`${section} of the approved proposal has no targeted row.`]);
    }
    if (full && number) {
      throw new Missing('Give run targeted no --row: with no targeted row, it runs the test ' +
        'command of qory.yaml.', [plan.fast
        ? `${section} of the approved proposal has no targeted row.`
        : 'The run has no build plan.']);
    }
    if (number > targeted.length && targeted.length) {
      const most = targeted.length;
      throw new Missing(fit(`Give --row ${most === 1 ? '1' : `a number from 1 to ${most}`}: ` +
        `${section} has ${plural(most, 'targeted row')}.`), targeted.map((one, at) =>
        rowLine(io, at + 1, one)));
    }
    const rows = kind !== 'targeted' || full ? null
      : number ? [targeted[number - 1]].filter(Boolean) : targeted;
    const row = rows ? rows[0]
      : repositoryRow(io, full ? 'test' : kind, inputs, work.top, place.folder);
    if (!row) {
      throw new Missing(fit(`Add the kind ${kind} to ${section} of the build plan, then push ` +
        `it: version ${plan.version} has none.`));
    }
    // groups has { row, values } for each targeted row that runs, in the order of the table:
    // the rows of the paths, as rowsFor picks them, or with no path each row with a command, or
    // the one of --row, filled as valuesOf fills it with no path. It has no row when none of
    // them has a command.
    const live = (rows || []).filter((one) => one.command);
    const groups = (!live.length ? [] : paths.length
      ? lib.rowsFor(plan, paths.map((one) => ({ path: one })))
      : live.map((one) => ({ row: one, values: lib.valuesOf(one.command, []) })))
      .map((one) => ({ ...one, command: one.row.command && lib.fill(one.row.command,
        one.values) }));
    // A bad file of --inputs exits 3; a bad harness report is a red check, below.
    const limit = limits({ inputs: inputs && path.resolve(io.cwd, inputs), top: work.top,
      env: io.env, folder: place.folder });
    if (inputs !== undefined && limit.problem) {
      throw new Missing(limit.problem, limit.more, limit.listed);
    }
    const changed = lib.changesOf(work, plan);
    let record = newRecord(lib.artifactFolder(io));
    const values = secrets.secretValues(io.env);
    const shown = (file) => secrets.shown(file, values);
    // The record of a run of one row has the members of rowOf, with its filled command, and that
    // of two rows or more has groups, one entry per row, red until its run is green.
    const several = groups.length > 1;
    const rowOf = (one) => ({ command: one.command && shown(one.command),
      result_file: one.row.resultFile, format: one.row.format });
    const group = (one, ran) => ({ ...rowOf(one),
      exit: ran ? ran.result.exit : null, state: ran ? ran.state : 'red' });
    const base = {
      verb: 'run', kind, ...(folder === undefined ? {} : { folder }),
      ...(several ? { groups: groups.map((one) => group(one)) }
        : rowOf(groups[0] || { row, command: row.command })),
      run_id: (starts.homeQory(io, `run ${kind}`) || {}).run_id || null,
      session: rewrites.numberOf(io.env),
      top: shown(fs.realpathSync(work.top)), paths: paths.map(shown),
      ...(number ? { row: number } : {}), commit: work.commit,
      clean: changed.length === 0 && !work.excluded, build_plan: plan.version,
      at: new Date().toISOString(),
    };
    let done = finish(io, record, base);
    let where = `on ${toStart ? 'the start commit ' : ''}${short(work.commit)}` +
      `${changed.length ? ' with uncommitted changes' : ''}`;
    if (work.excluded) {
      return done('red', [work.excluded.split('\n')], `Ran no ${kind} command ${where}.`, {},
        true);
    }
    // A plan with no targeted command runs zero tests, and zero tests are red.
    if (kind === 'targeted' && !full &&
      !(groups.length && groups.every((one) => one.command))) {
      return done('red', [[...fit(`Set a targeted command in ${section} of the build plan, ` +
        'then push it.').split('\n'),
        'Without one no test runs, and a run with zero tests is red.']],
      `Ran no targeted command ${where}.`, {}, true);
    }
    // The project's tests are the proof of a kind with needs_tests, so a run of none is red. While
    // a merge is in progress, its change is that of the base too.
    if (full && !row.command && !merge && plan.fast &&
      lib.kindIs(lib.TRACK_LISTS, plan.kind, 'needs_tests')) {
      return done('red', [`Set commands.test in qory.yaml: ${plan.kind} needs a test command.`],
        `Ran no test command ${where}: qory.yaml sets none, so the check is red.`, {}, true);
    }
    if ((full || kind !== 'targeted') && !row.command) {
      return done('none', [], `Ran no ${kind} command ${where}: qory.yaml sets ` +
        `${full ? 'no test command' : 'none'}.`);
    }
    if (limit.problem) {
      return done('red', limitFindings(limit), `Ran no ${kind} command ` +
        `${where}: its time limit is unknown, so the check is red.`,
      { limit_source: limit.source }, true);
    }
    const minutes = limit.minutes[full ? FULL : KINDS[kind]];
    const extra = { limit_minutes: minutes, limit_source: limit.source };
    // guarded runs the commands of the call and puts back what they change in the checkout of
    // the folder, and in the run's checkout, where the install and the app run. The copy of
    // --start is removed after the call.
    const main = git.top(Missing, io.cwd, io.env);
    const guarded = (body) => putBack.guard(io, [
      ...(toStart ? [] : [{ top: work.top, name: place.name }]),
      ...(main === work.top ? [] : [{ top: main, name: '.' }]),
    ].map((one) => ({ ...one, files: putBack.stepFiles(io, plan, one.name) })), body);
    // The copy of --start is a new folder, so no record has its state.
    const prepare = () => guarded(() => (kind === 'targeted'
      ? prepareOnce(io, work.top, minutes, `run ${kind}`, limit.minutes[FULL])
      : installOnce(io, limit.minutes[FULL], `run ${kind}`)));
    if (reuse(io, `run ${kind}`, base, work, prepare)) return 0;
    // The id has the time, and the record of the check must be newer than that of the install.
    record = newRecord(lib.artifactFolder(io));
    done = finish(io, record, base);
    let result;
    // On the start commit, a path that it lacks has no answer, and neither has a run whose install
    // there gave none.
    let unanswered = false;
    const noAnswer = (cause) => {
      const findings = [['Take the change as the cause of the red test: the start commit gave ' +
        'no answer.', cause]];
      unanswered = true;
      return { state: 'red', findings, reasons: findings.flat(), counts: null, skips: [],
        reruns: [], results: [], failed: [], unknown: true };
    };
    // withInstall returns the results of tryIn(top, null), one per row, in the copy of --start.
    // With a red row, or no result, it installs in a copy without the ignored folders, and the
    // result of tryIn(that copy, results, its io of movedTo) counts for each such row.
    const withInstall = (tryIn, rows) => {
      const command = toStart && installOf(io, folder);
      if (!command) return tryIn(work.top, null);
      prepareOnce(io, work.top, minutes, `run ${kind}`, limit.minutes[FULL]);
      let first;
      try {
        first = tryIn(work.top, null);
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
        // The app did not start, so no command ran.
        first = rows.map(() => ({ state: 'red', result: {}, logs: [],
          deadline: Date.now() + minutes * (io.minuteMs || 60000) }));
      }
      const red = first.filter((one) => one.state === 'red');
      if (!red.length) return first;
      const lost = (cause) => first.map((one) => (one.state === 'red'
        ? { ...one, ...noAnswer(cause) } : one));
      const deadline = Math.max(...red.map((one) => one.deadline));
      if (Date.now() >= Math.min(deadline, runner.capOf(io))) {
        return lost('No time was left for the install there.');
      }
      const bare = copy.bare();
      const there = movedTo(io, git.top(Missing, io.cwd, io.env), bare);
      const got = installIn(there, { copy: bare, command, minutes, record, deadline });
      extra.start_install = got.entry;
      if (got.cause) return lost(got.cause);
      where += ' after its install';
      return tryIn(bare, first, there).map((one, at) => one || first[at]);
    };
    // In the step checks, a run of one new check on the start commit must fail a test.
    let designed = false;
    let mustFail = false;
    const before = failed.length && fixing(io, `run ${kind}`) ? redBefore(io, { failed,
      top: work.top, base, commit: sessionStart(io, work.top) }) : null;
    const lacks = toStart && kind === 'targeted'
      ? paths.find((one) => !fs.existsSync(path.join(work.top, one))) : undefined;
    if (lacks !== undefined) {
      result = { ...noAnswer(`It has no ${quote(shown(lacks))}.`), result: {}, logs: [] };
    } else if (kind === 'targeted' && !full) {
      const files = groups.map((one) => one.row.resultFile &&
        runner.relative(work.top, one.row.resultFile));
      if (!files.every(Boolean)) {
        return done('red', [[`Set the Result file of targeted in ${plan.fast ? 'the proposal'
          : 'the build plan'} to a path in the checkout, then push it.`, 'Without it no test ' +
          'counts, so the check is red.']], `Ran no targeted command ${where}.`, extra, true);
      }
      // On the fast track the rows are those of the approved proposal, but for a row that a
      // module offers.
      const wordsOf = ({ offered }) => runner.planWords('targeted', { alone: paths.length === 1,
        ...(offered ? { file: `check-commands.json of the module ${offered}` }
          : plan.fast ? { file: 'proposal.md' } : {}) });
      // A failed test runs alone only from a path of the run, or with no path, from a file
      // that git tracks.
      const tracked = paths.length ? null : new Set(git.ok(Missing, work.top, ['ls-files', '-z'],
        'Run the verb in the checkout of the work', { env: io.env }).split('\0'));
      const allowed = (file) => (tracked ? tracked.has(file) : paths.some((one) =>
        file === one || file.startsWith(one.endsWith('/') ? one : `${one}/`)));
      const inStep = paths.length === 1 && onStart(io, start, work) && checksRunning(io);
      // Each row has the whole limit, so a slow row takes no time from the rows after it. A row
      // with a Result file and no Result format, which the check of a plan finds, gets the
      // finding of a format with no reader.
      // With a serve row, the app runs for the checks, and its start counts against no limit
      // of a check. Also with --folder, it is the app of ## Commands, at the top of the run's
      // checkout, as the lock writes it for Verify.
      const app = appOf(io, lib.readPlan(pinned, { none: true }));
      const top = app && (toStart && folder === undefined ? work.top
        : git.top(Missing, io.cwd, io.env));
      const base = toStart || io.everySkip || checksRunning(io) ? null
        : skipBase(io, read, here, place, given);
      // tryIn runs each row in cwd, or with first, the results of the first try on the start
      // commit, only its red rows, each until the deadline of its first try.
      const tryIn = (cwd, first, on = io) => withApp(on, app, first ? cwd : top, minutes,
        `run ${kind}`, (env) => groups.map((one, at) => (first && first[at].state !== 'red' ? null
          : runner.targeted({ cwd,
            skipsLater: base !== null || before !== null,
            known: before ? before.known(shown(one.command)) : undefined,
            command: one.row.command, values: one.values, resultFile: files[at],
            format: one.row.format || 'none', rerun: one.row.rerun, minutes,
            deadline: first ? first[at].deadline : undefined,
            logOf: (run) => record.log([...(first ? ['installed'] : []),
              ...(several ? [at + 1] : []), run].join('-')), env,
            allowed, tests: tracked ? [...tracked] : paths, repeat: !inStep,
            words: wordsOf(one.row),
            minuteMs: io.minuteMs, cap: runner.capOf(io), proc: io.proc,
            memoryEvents: io.memoryEvents, plugin: io.plugin }))),
        cwd, limit.minutes[FULL]);
      const ran = guarded(() => {
        const all = withInstall(tryIn, groups)
          .map((one, at) => (before ? before.judged(one, shown(groups[at].command)) : one));
        if (before && before.rows.length) extra.first_call = before.rows;
        if (!all.some((one) => one.skips.length)) return all;
        if (base === null) return all.map((one, at) => withSkips(one, [],
          wordsOf(groups[at].row), null, null));
        const step = buildStep(io);
        const known = skippedAtStart(io, { top: work.top, commit: base, name: place.name, record,
          step, minutes, full: limit.minutes[FULL], ran: all, paths, allowed, shown, app,
          appTop: folder === undefined ? null : top, install: installOf(io, folder),
          rows: groups.map((one, at) => ({ ...one.row, resultFile: files[at] })) });
        extra.start_skips = known.runs;
        if (known.install) extra.start_install = known.install;
        return all.map((one, at) => withSkips(one, known.skipped[at], wordsOf(groups[at].row),
          known.unsure[at], step ? { added: known.added[at],
            named: (skips) => namesOf(skips, shown).map((name) => quote(name)) } : null));
      });
      result = several ? together(ran) : ran[0];
      designed = inStep && result.state === 'red' && failedRight(ran[0], paths[0], work.top,
        groups[0].values);
      mustFail = inStep && result.state === 'green';
      if (several) extra.groups = groups.map((one, at) => group(one, ran[at]));
    } else {
      // On the fast track, run targeted runs the test command, with the limit of the full
      // suite: its exit status is the result. Lint, types and build run only the install.
      result = guarded(() => {
        if (full) prepareOnce(io, work.top, minutes, `run ${kind}`, minutes);
        else installOnce(io, limit.minutes[FULL], `run ${kind}`);
        const tryIn = (cwd, first, on = io) => [runner.fast({ cwd,
          kind: full ? 'test' : kind, verb: kind, command: row.command, minutes, env: on.env,
          deadline: first ? first[0].deadline : undefined,
          logOf: first ? (run) => record.log(`installed-${run}`) : record.log,
          words: full ? runner.planWords('test', { key: FULL }) : undefined,
          resultFiles: full ? [...lib.resultFiles(io, work.top, place.name)] : [],
          minuteMs: io.minuteMs, cap: runner.capOf(io), proc: io.proc,
          memoryEvents: io.memoryEvents })];
        return (full ? withInstall(tryIn, [row]) : tryIn(work.top, null))[0];
      });
    }
    extra.clean_after = stays(io, work, plan);
    const { counts } = result;
    const green = result.reruns.filter((one) => one.state === 'green');
    const alone = green.map((one) => one.file ?? one.test);
    // A rerun is of a file, or of a test with a rerun template; the runs of several rows may
    // have both.
    const kinds = new Set(green.map((one) => (one.test !== undefined ? 'test' : 'file')));
    const [unit, units] = kinds.size === 1 ? [[...kinds][0], `${[...kinds][0]}s`]
      : ['file or test', 'files or tests'];
    // A file or test that passed only alone gets a separate line before the last line.
    const flaky = result.state === 'green' && alone.length
      ? [`Make ${alone.length === 1 ? `one ${unit}` : `${alone.length} ${units}`} pass when ` +
        `run with the other tests.\n${alone.slice(0, 3).map((one) => quote(shown(one)))
          .join(', ')}${alone.length > 3 ? ` and ${alone.length - 3} more ${units}` : ''} ` +
        'passed only when run alone.'] : [];
    // past has the tests that were red before the fix, too.
    const past = result.before || { failed: [], skipped: [] };
    const wasSkipped = (result.old || []).length + past.skipped.length;
    const told = [
      counts ? `, ${plural(counts.tests, 'test')}` : '',
      flaky.length ? `, ${plural(alone.length, unit, units)} green only alone` : '',
      past.failed.length ? `, ${past.failed.length} failed as before` : '',
      wasSkipped ? `, ${wasSkipped} skipped as before` : '',
    ].join('');
    // A red run that the checks step needs prints no finding: its failed test is the result
    // that the step needs.
    const as = designed ? ' The check failed a test, as a new check must before the build.'
      : mustFail ? ' A new check must fail a test before the build.'
        : unanswered ? ' The start commit gave no answer.' : '';
    // oldNames lists the file of each test that is skipped on the start commit too, or the name
    // of a test whose file the result file does not name.
    const old = result.old || [];
    const oldNames = namesOf(old, shown);
    const oldUnit = old.every((one) => one.file) ? 'file' : 'test';
    const oldLine = old.length ? [`Name ${oldNames.length === 1 ? `this ${oldUnit}`
      : `these ${oldUnit}s`} in your report: ${plural(old.length, 'test')} ` +
      `${old.length === 1 ? 'is' : 'are'} skipped, as on the start commit.\n` +
      oldNames.map((one) => quote(one)).join('\n')] : [];
    // Each file that was red before the fix, with the error of its first failed test.
    const errorOf = (name) => {
      const { message = '' } = past.failed.find((one) => namesOf([one], shown)[0] === name);
      return message && !secrets.scanLine(message, values) ? `: ${lib.plainLine(message)}` : '';
    };
    const pastLines = [
      ...(past.failed.length ? [['Red before the fix, so these do not count:',
        ...namesOf(past.failed, shown).map((one) => `${quote(one)}${errorOf(one)}`)].join('\n')]
        : []),
      ...(past.skipped.length ? [['Skipped before the fix, so these do not count:',
        ...namesOf(past.skipped, shown).map((one) => quote(one))].join('\n')] : []),
    ];
    const what = number ? `${kind} row ${number}` : kind;
    return done(result.state, designed ? [] : [...result.findings, ...flaky, ...oldLine,
      ...pastLines],
      result.state === 'none' ? `Ran ${what} ${where}: not run, ` +
        (past.skipped.length ? `${plural(wasSkipped, 'test')} skipped before the fix too.`
          : `${plural(old.length, 'test')} skipped on the start commit too.`)
        : `Ran ${what} ${where}: ${result.state}${told}.${as}`, {
      ...extra,
      ...(old.length ? { skipped_at_start: { tests: old.length, names: oldNames } }
        : {}),
      exit: result.result.exit,
      signal: result.result.signal,
      timed_out: Boolean(result.result.timedOut),
      ...(result.result.oomKilled ? { oom_killed: true } : {}),
      seconds: Math.round((result.result.ms || 0) / 1000),
      counts: counts && { tests: counts.tests, failed: counts.failed, skipped: counts.skipped },
      reruns: result.reruns,
      logs: result.logs.map((log) => log.split('/').pop()),
      ...(result.results.length ? { result_files: result.results.map((one) =>
        path.basename(one)) } : {}),
    }, Boolean(result.unknown), [...(number ? [rowLine(io, number, row)] : []),
      ...resultLines(result.state === 'red' || past.failed.length
        ? result.failed.map((one) => path.basename(one)) : [])]);
  }

  // mergeOf returns qory's merge of the base in the checkout here of the folder place, as
  // git.baseMerge returns it, while it is in progress, else null. given is the path of --inputs.
  function mergeOf(io, given, here, place) {
    const { merge } = starts.readStart(io.cwd, given, io.env, undefined, undefined, place.folder);
    const found = git.baseMerge(here.top, io.env, merge);
    return git.inProgress(here.top, io.env, found) ? found : null;
  }

  // fixing reports whether the session of io, which calls verb, is one of fix-failed-checks. It
  // starts no step, and commits a fix only after its tests, so HEAD is the commit before the fix.
  function fixing(io, verb) {
    const qory = starts.homeQory(io, verb);
    return Boolean(qory) && isObject(qory.workflow) && qory.workflow.name === 'fix-failed-checks';
  }

  // sessionStart returns the commit of qory.start_commits, in the inputs.json of the harness
  // home, for the checkout at top, or null.
  function sessionStart(io, top) {
    const list = (starts.homeQory(io, 'run targeted') || {}).start_commits;
    const real = (one) => (isObject(one) && typeof one.path === 'string' &&
      fs.existsSync(one.path) ? fs.realpathSync(one.path) : null);
    const found = (Array.isArray(list) ? list : []).find((one) => real(one) ===
      fs.realpathSync(top));
    return found ? found.commit : null;
  }

  // startOf returns the start commit of here, the checkout of the folder name of the run, for
  // run --start, with read the read of --inputs: on the fast track the base of the attempt's
  // first row in the build ledger (attemptBase of lib/feedback.cjs), on another track the base
  // of the folder's first row, each as startIn of lib/start.cjs takes it: HEAD descends from it.
  // With none, it exits 3.
  function startOf(io, read, here, name) {
    const from = (commit) => (typeof commit === 'string'
      ? starts.startIn(io, here.top, commit, here.commit) : null);
    const folderOf = (row) => (typeof row.folder === 'string' ? row.folder : '.');
    let steps = [];
    try {
      const ledger = lib.readLedger(lib.artifactFolder(io));
      if (ledger && Array.isArray(ledger.steps)) steps = ledger.steps.filter(lib.isObject);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    const first = read && read.track === lib.TRACK_LISTS.track
      ? from(lib.attemptBase(steps, name, here.commit, lib.TRACK_STEP))
      : steps.filter((row) => folderOf(row) === name).map((row) => from(row.base)).find(Boolean);
    if (first) return first;
    throw new Missing('Run --start only after step begin, from the checkout of the work.',
      ['The build ledger has no start commit of this checkout that HEAD descends from.']);
  }

  // skipBase returns the commit whose skipped tests are none of the work, for the folder place
  // of the run in the checkout here: startOf, or baseCommit of lib/git.cjs by the inputs.json
  // of the harness home, or outside a run that at given, which an agent can write, when it
  // descends from startOf, as after a merge of the base between two sessions, or when the build
  // ledger has no start commit, as in a session that merges the base. baseCommit is a commit of
  // the target's history, so it has no skip that only the work made. The start of the session
  // is no such commit: it has the skips of the work before, and lacks those that a merge brings
  // in. It returns null when the checkout lacks the commit, or with no such commit.
  // shortcut: on a person's change request, the skips that the person made before count as work
  // in resolve-conflicts and fix-failed-checks; a resolution that takes back a skip that the work
  // had removed passes as old; and when startOf has commits of the branch, a skip that a later
  // merge of the base brings in counts as work. Compare with both commits when one is seen.
  function skipBase(io, read, here, place, given) {
    const known = (find) => {
      try {
        return find();
      } catch (error) {
        if (error instanceof Missing) return null;
        throw error;
      }
    };
    const first = known(() => startOf(io, read, here, place.name));
    const base = known(() => {
      const home = starts.homeQory(io, 'run targeted');
      const start = home ? starts.baseMembers(home, undefined, place.folder)
        : starts.readStart(io.cwd, given, io.env, undefined, undefined, place.folder);
      return start.branchBase &&
        git.resolve(here.top, io.env, git.baseCommit(here.top, io.env, start));
    });
    return first && !(base && git.descends(here.top, io.env, first, base)) ? first : base;
  }

  // skippedAtStart finds which skipped tests of ran, the results of rows, are skipped at commit
  // too, the start commit of the checkout at top. For each row with skipped tests, it runs the
  // command of the row in one copy of that commit, with the files of those tests, or with every
  // path of the run when the result file does not name a file for each, until the deadline of the
  // row. Only a run that exits 0 with no failed test counts: a test tool also skips tests after a
  // failure, in any file. A row whose first try there gave no such answer, with time left, runs
  // once more in a copy without the ignored folders, after install, the command of installOf, in
  // it (installIn). A run that a record of the session has, with the same commit, folder and
  // command, does not run again. It returns { skipped, runs, unsure, added, install }: skipped has
  // for each row the testId of each test skipped at commit, runs the entries for the record, unsure
  // for each row 'late' when no time was left, 'oom' when the run ran out of memory, 'red' when it
  // gave no other answer, also after a failed install, else null, added for each row the files of
  // its skipped tests that commit does not have, and install the entry of installIn, if it ran.
  // app and appTop start the app as for the checkout, in the copy when appTop is null.
  // With step set, as buildStep returns it, a run with no answer is in runs too, with skipped
  // null, and is not tried again: with finished false, after a time-out or with no app, no run
  // starts at that commit for the folder; with finished true, none of the same command. A
  // session with no such step cannot explain a skip, so there each call tries again.
  // shortcut: a session can edit a record of .reports/runs/, as checksRunning says of the ledger.
  function skippedAtStart(io, { top, commit, name, record, step, minutes, full, ran, rows, paths,
    allowed, shown, app, appTop, install }) {
    const added = ran.map(() => []);
    const wanted = ran.map((one, at) => {
      if (!one.skips.length) return null;
      const files = [...new Set(one.skips.map((test) => test.file))];
      const only = files.every((file) => file !== null && allowed(file)) ? files : paths;
      const there = only.length ? git.ok(Missing, top, ['ls-tree', '-z', '--name-only', commit,
        '--', ...only.map((file) => file.replace(/\/$/, ''))], 'Run the verb in the checkout of ' +
        'the work', { env: io.env }).split('\0').filter(Boolean) : [];
      if (only.length && !there.length) return null;
      if (only === files) added[at] = files.filter((file) => !there.includes(file));
      const values = lib.valuesOf(rows[at].command, there);
      return { at, there, values, command: shown(lib.fill(rows[at].command, values)) };
    }).filter(Boolean);
    const skipped = ran.map(() => []);
    const unsure = ran.map(() => null);
    const known = lib.readRecords(lib.artifactFolder(io)).flatMap((one) =>
      (Array.isArray(one.start_skips) ? one.start_skips.filter(isObject) : []));
    const runs = [];
    const here = known.filter((old) => old.commit === commit && old.name === name);
    const missing = wanted.filter((one) => {
      const got = here.find((old) => old.command === one.command && Array.isArray(old.skipped));
      if (got) skipped[one.at] = got.skipped;
      const late = Date.now() >= ran[one.at].deadline;
      if (!got) unsure[one.at] = late ? 'late' : 'red';
      const tried = step && here.some((old) => old.finished === false ||
        (old.finished === true && old.command === one.command));
      return !got && !late && !tried;
    });
    if (!missing.length) return { skipped, runs, unsure, added };
    const copies = [];
    let installed;
    // tryIn runs the rows of todo in the copy cwd, and returns those that need the install.
    const tryIn = (cwd, todo, label, last, on = io) => {
      const open = [];
      withApp(on, app, appTop || cwd, minutes, 'run targeted', (env) => {
        for (const one of todo) {
          const { at, there, values, command } = one;
          const row = rows[at];
          const got = runner.targeted({ cwd, command: row.command, values,
            resultFile: row.resultFile, format: row.format || 'none', minutes,
            logOf: () => record.log(`${label}-${at + 1}`), env, allowed: () => false,
            tests: there, minuteMs: io.minuteMs, deadline: ran[at].deadline, proc: io.proc,
            memoryEvents: io.memoryEvents, plugin: io.plugin, skipsLater: true });
          if (!got.counts || got.counts.mismatch || got.counts.failed || got.result.exit !== 0) {
            if (!last && !got.timedOut) {
              open.push(one);
              continue;
            }
            unsure[at] = 'red';
            const oom = got.result.oomKilled;
            if (oom || got.timedOut) unsure[at] = oom ? 'oom' : 'late';
            if (step) runs.push({ commit, name, command, skipped: null, finished: !got.timedOut,
              ...(oom ? { oom_killed: true } : {}) });
            if (step && got.timedOut) break;
            continue;
          }
          skipped[at] = got.skips.map(testId);
          unsure[at] = null;
          runs.push({ commit, name, command, skipped: skipped[at] });
        }
      }, cwd, full);
      return open;
    };
    try {
      copies.push(startCopy(io, top, commit));
      let open = missing;
      try {
        open = tryIn(copies[0], missing, 'start', !install);
      } catch (error) {
        // With no app, no command ran, and the install can be what it needs.
        if (!install || !(error instanceof Missing)) throw error;
      }
      if (open.length) {
        copies.push(startCopy(io, top, commit, true));
        const there = movedTo(io, top, copies[1]);
        const got = installIn(there, { copy: copies[1], command: install, minutes, record,
          deadline: Math.max(...open.map((one) => ran[one.at].deadline)) });
        installed = got.entry;
        if (got.cause) {
          for (const { at, command } of open) {
            unsure[at] = installed.timed_out ? 'late' : 'red';
            if (step) runs.push({ commit, name, command, skipped: null,
              finished: !installed.timed_out });
          }
        } else tryIn(copies[1], open, 'installed', true, there);
      }
    } catch (error) {
      // With no copy or no app, no test is known as skipped at commit, so each stays red.
      if (!(error instanceof Missing)) throw error;
      if (step) runs.push({ commit, name, skipped: null, finished: false });
    } finally {
      removeCopies(io, copies, 'run targeted');
    }
    return { skipped, runs, unsure, added, install: installed };
  }

  // namesOf returns the file of each test of skips once, or the name of a test whose file the
  // result file does not name, as shown shows it.
  const namesOf = (skips, shown) => [...new Set(skips.map((one) => one.file ||
    one.key.trim().replace('\n', ' ')))].map(shown);

  // withSkips returns one, the result of a row, judged with its skipped tests: old lists those
  // that known, the testIds at the start commit, has, each entry of known for one test. Every
  // other skipped test makes the row red, with the finding of unsure, as skippedAtStart returns
  // it. step is null, or in a step of Build { added, named }: a test of a file of added is new, so
  // it gets the finding of a new skip, and named returns the names of the other tests for theirs.
  // With every test in old, the state is none.
  function withSkips(one, known, words, unsure, step) {
    const left = [...known];
    const old = one.skips.filter((test) => {
      const at = left.indexOf(testId(test));
      if (at >= 0) left.splice(at, 1);
      return at >= 0;
    });
    const fresh = one.skips.filter((test) => !old.includes(test));
    if (fresh.length) {
      const isNew = (test) => !unsure || Boolean(step) && step.added.includes(test.file);
      const added = fresh.filter(isNew);
      const others = fresh.filter((test) => !isNew(test));
      const findings = [
        ...(added.length ? [words.skipped(added.length)] : []),
        ...(others.length ? [step ? words.unexplained(others.length, step.named(others))
          : unsure === 'oom' ? words.oom()
            : words.uncompared(others.length, unsure === 'late')] : []),
        ...one.findings];
      return { ...one, old, state: 'red', findings, reasons: findings.flat(),
        unknown: one.unknown || one.counts.failed === 0 };
    }
    const all = old.length + (one.before ? one.before.skipped.length : 0);
    return { ...one, old, state: one.state === 'green' && all && all === one.counts.tests
      ? 'none' : one.state };
  }

  // startCopy writes a copy of the checkout at top, at commit, to a new folder of the system's
  // temporary folder, and returns that folder; run removes it. The copy has each entry that git
  // ignores in the checkout, such as installed dependencies, but none under .qory, and no
  // untracked file that git does not ignore. With bare set, it has the ignored files alone, such as
  // .env.local, and no ignored folder and no link: installed packages can hold paths of the
  // checkout, and an install in the copy would then change it.
  // shortcut: it copies each ignored entry, build output too; copy fewer when a copy is too slow.
  function startCopy(io, top, commit, bare = false) {
    const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'qory-start-')));
    try {
      secondRuns.clone(io, top, folder, commit, 'Run --start again');
      const ignored = git.ok(Missing, top, ['ls-files', '-z', '--others', '--ignored',
        '--exclude-standard', '--directory'], 'Run --start in the checkout of the work',
      { env: io.env }).split('\0').filter(Boolean).map((one) => one.replace(/\/$/, ''));
      for (const rel of ignored.filter((one) => one !== '.qory' && !one.startsWith('.qory/'))) {
        if (bare && !fs.lstatSync(path.join(top, rel)).isFile()) continue;
        fs.cpSync(path.join(top, rel), path.join(folder, rel), { recursive: true,
          verbatimSymlinks: true });
      }
      return folder;
    } catch (error) {
      const left = secondRuns.removeCopy(folder, 'run --start');
      if (left) io.err.write(`${left}\n`);
      throw error;
    }
  }

  // withOffered returns plan, as readPlan returns it, with the targeted rows that the modules
  // offer for the checkout at top after its own, and offered set, when a path of paths has no
  // row of its own and one of those rows matches it: the test of a second test tool that failed
  // in CI has no row in the proposal of the fast track. Else it returns plan. When qory.yaml has
  // to pick a module first, it exits 3 with the findings of offeredTargeted. inputs and folder
  // are those of the settings, as repositoryRow takes them.
  function withOffered(io, plan, paths, { inputs, top, folder }) {
    const left = paths.filter((one) => !lib.matcher(plan)(one).length);
    if (!left.length) return plan;
    const got = repositorySettings.read({ inputs: inputs && path.resolve(io.cwd, inputs), top,
      env: io.env, folder });
    if (got.problem) throw new Missing(got.problem, got.more);
    const { rows, findings } = lib.offeredTargeted({ plugin: io.plugin, env: io.env, top,
      settings: got.settings, folder, paths: left });
    if (findings.length) throw new Missing(findings[0], findings.slice(1), true);
    const all = { ...plan, offered: true, commands: { ...plan.commands,
      targeted: [...(plan.commands.targeted || []), ...rows] } };
    return left.some((one) => lib.matcher(all)(one).length) ? all : plan;
  }

  // repositoryRow returns { command } of kind, a fast kind or test, as the qory.yaml of the
  // checkout whose top folder is top sets it, from inputs, or from the entry of folder, a
  // folder of the run below the working folder (commands of lib/repository-settings.cjs).
  // command is null for none. Inputs that cannot be read exit 3.
  function repositoryRow(io, kind, inputs, top, folder) {
    const got = repositorySettings.commands({ inputs: inputs && path.resolve(io.cwd, inputs),
      top, env: io.env, folder });
    if (got.problem) throw new Missing(got.problem, got.more);
    return { command: got.commands[kind] || null };
  }

  // checksRunning reports whether the build ledger of the session of io has a running row of
  // the step checks, in which the acceptance check writer runs each new check on the start
  // commit, where it must fail. A ledger that cannot be read has none.
  // shortcut: a session can edit .reports/build-ledger.json, so a forged row changes the last
  // line of a red run; the record stays red. Replace it when run reads the stored ledger.
  const checksRunning = (io) => rowRunning(io, (row) => row.kind === 'checks');

  // buildStep reports whether that ledger has a running step that changes the code, whose
  // report can explain a skipped test.
  const buildStep = (io) => rowRunning(io, (row) => lib.STEP.test(row.id));

  function rowRunning(io, fits) {
    try {
      const ledger = lib.readLedger(lib.artifactFolder(io));
      return Boolean(ledger) && ledger.steps.some((row) => row.state === 'running' && fits(row));
    } catch (error) {
      if (error instanceof Missing) return false;
      throw error;
    }
  }

  // onStart reports whether HEAD of the checkout work is the start commit that start, the
  // read of --inputs, lists for it, as startIn of lib/start.cjs takes it.
  function onStart(io, start, work) {
    const real = (one) => {
      try {
        return fs.realpathSync(one);
      } catch {
        return null;
      }
    };
    const top = real(work.top);
    return Boolean(start && start.commits && top) && start.commits.some((one) =>
      real(one.path) === top &&
      starts.startIn(io, work.top, one.commit, work.commit) === work.commit);
  }

  // failedRight reports whether one, the result of a red run targeted of check, a path from
  // top, the top of the checkout, as runner.targeted returns it, with values, what filled the
  // command (lib.valuesOf), is the red run that a new check needs on the start commit: the
  // row ran its command within the limit and the memory of the container, and wrote its Result
  // file, with 1 test or more, none skipped, 1 failed or more, and no failed test in a file
  // that the Result file names and that is not check. Many runners name no file of a test: a
  // failed test with no file counts only when check is a value of the command, so that the
  // command ran that file alone. A failed file that the Result file names ran again alone, and
  // a green rerun made the run green.
  // Only the log shows whether a test failed because the outcome is missing or from an error
  // of the check: an error element of JUnit can be either, and other formats have none.
  function failedRight(one, check, top, values) {
    if (one.state !== 'red' || !one.counts || one.counts.mismatch || one.counts.tests === 0 ||
      one.counts.failed === 0 || one.counts.skipped > 0 || one.timedOut || one.unknown) {
      return false;
    }
    const own = path.normalize(check);
    const named = one.counts.failures.filter((test) => test.file !== null);
    if (named.some((test) => runner.relative(top, test.file) !== own)) return false;
    return named.length === one.counts.failures.length ||
      values.some((value) => path.normalize(value) === own);
  }

  // together returns the result of a run of two targeted rows or more from ran, the result of
  // each row as runner.targeted returns it: green only when no row is red and one is green, with
  // the findings, the reruns, the logs and the results of every row, the sum of the counts of the
  // rows that have counts, the exit and the signal of the first row that is not green, and unknown
  // when a row has no result.
  function together(ran) {
    const red = ran.find((one) => one.state === 'red');
    const counted = ran.filter((one) => one.counts);
    const sum = (name) => counted.reduce((all, one) => all + one.counts[name], 0);
    const findings = ran.flatMap((one) => one.findings);
    return {
      state: red ? 'red' : ran.every((one) => one.state === 'none') ? 'none' : 'green',
      old: ran.flatMap((one) => one.old || []), findings, reasons: findings.flat(),
      before: { failed: ran.flatMap((one) => (one.before ? one.before.failed : [])),
        skipped: ran.flatMap((one) => (one.before ? one.before.skipped : [])) },
      counts: counted.length ? { tests: sum('tests'), failed: sum('failed'),
        skipped: sum('skipped') } : null,
      reruns: ran.flatMap((one) => one.reruns), logs: ran.flatMap((one) => one.logs),
      results: ran.flatMap((one) => one.results),
      failed: ran.flatMap((one) => (one.state === 'red' || (one.before &&
        one.before.failed.length) ? one.failed : [])),
      result: { exit: (red || ran[0]).result.exit, signal: (red || ran[0]).result.signal,
        timedOut: ran.some((one) => one.result.timedOut),
        oomKilled: ran.some((one) => one.result.oomKilled),
        ms: ran.reduce((all, one) => all + (one.result.ms || 0), 0) },
      unknown: ran.some((one) => one.unknown),
    };
  }

  // runLocked runs the checks of the acceptance lock that counts, of the criteria of
  // criteria, or every check without one. Before any run, each locked file, the file of each
  // check, must have the SHA-256 of the lock: else no check runs, and the call is red. The
  // code that one check runs can change the file of a later check, so the file of each check
  // is hashed again just before that check runs, and every locked file once more after the
  // last check: a change makes the call red, and no later check runs. Each check runs once,
  // in the folder of its repository, with no path and no rerun, for at most the limit of the
  // targeted checks, and only when its command
  // of the lock is that of the targeted row of its path in the build plan, filled with the
  // path (checkRow of lib/plan.cjs): the writer of the lock wrote that text, so another
  // command is red and does not run. A check is green only when the command exits 0 and wrote
  // the Result file of its row, relative to the folder of its repository, with 1 test or more,
  // none skipped or failed, read by the reader of the format that the lock has for the check.
  // One record has every check. pinned is
  // io with the folder of the build plan, as start.planIo returns it. again is the start of
  // the run, as start.readStart returns it, for the second run of `--second-run`, else false.
  // steps is the folder of qory.step_results in Verify, else null: then no check runs, and
  // readChecks judges the result of each check that qory ran before the session. In Verify
  // the call reads no build plan, which the start of Verify lacks: the Result files and the
  // kept files come from the step manifest of the lock, and the record has the build-plan
  // version that the lock records.
  function runLocked(io, pinned, criteria, inputs, again, steps) {
    const { lockType, readLock, changedFiles } = lib.lockReader;
    const plan = steps ? null : lib.readPlan(pinned);
    // table returns the commands of folder, the folder of a locked file: those of ## Commands
    // in <name> for the folder of the change request <name>, else those of ## Commands.
    const tables = new Map();
    const table = plan && ((folder) => {
      if (!folder.startsWith(`${FOLDERS}/`)) {
        return { version: plan.version, commands: plan.commands, fast: plan.fast };
      }
      const name = folder.slice(FOLDERS.length + 1);
      if (!tables.has(name)) {
        tables.set(name, { version: plan.version, fast: plan.fast,
          commands: lib.readPlan(pinned, { folder: name }).commands });
      }
      return tables.get(name);
    });
    const work = git.checkout(Missing, io, lib.runId);
    // A record under .reports/ that git tracks is no record of this call, and matrix ignores
    // it; the call refuses a commit that tracks one, so the writer learns it at once.
    const held = git.ok(Missing, work.top, ['ls-files', '-z', '--', '.reports'],
      'Run the verb in the checkout of the work', { env: io.env }).split('\0').filter(Boolean);
    if (held.length) {
      throw new Missing(`Remove ${held[0]} from the commit, then run locked again.\n` +
        `Git tracks ${plural(held.length, 'file')} in .reports/ of the checkout: ` +
        `${held.slice(0, 3).join(', ')}${held.length > 3 ? ' and more' : ''}.`);
    }
    const limit = limits({ inputs: inputs && path.resolve(io.cwd, inputs), top: work.top,
      env: io.env });
    if (inputs !== undefined && limit.problem) {
      throw new Missing(limit.problem, limit.more, limit.listed);
    }
    const def = lockType(io);
    // In Verify, the lock is the version that qory ran, as source.json of the step results
    // names it. Elsewhere in a run, it pulls the lock, and writes it to the cache of the lock,
    // so a cache that an agent's process wrote cannot change which checks run.
    const lock = readLock(io, def, null, again ? 'run locked --second-run' : 'run locked',
      { pinned: true, fresh: true });
    if (!lock.version) {
      // A stored lock that the schema of the type refuses is in the store: a pull changes
      // nothing, and the next lock is a first lock. In Build, approved checks whose lock no
      // longer counts, such as one of a cancelled run, are lost, as for the writer: Build
      // writes the checks again.
      const lost = !lock.unfit && !steps && !again && locks.lost(io, 'run locked');
      throw new Missing(lock.unfit ? `Write the ${def.type} again: the stored one counts as ` +
        'no lock.' : lost ? `Write the acceptance checks again: index.json lists no ${def.type} ` +
        'version that counts.' : 'Pull the artifacts, then run locked again.\nindex.json lists ' +
        `no ${def.type} version that counts.`);
    }
    // In Build, a lock whose commit HEAD does not descend from counts as none, as for the
    // writer (verb changes): its files count for nothing, and Build writes the checks again.
    // Verify judges the checks that qory ran, and its second run restores the commit.
    if (!steps && !again && !lock.differs &&
      !git.descends(work.top, io.env, lock.data.commit, work.commit)) {
      throw new Missing('Write the acceptance checks again: the checkout lacks the commit of ' +
        `${lock.what}.`);
    }
    const unknown = lock.differs ? [] : criteria.filter((one) =>
      !lock.data.checks.some((check) => check.criterion === one));
    if (unknown.length) {
      throw new Missing(`Give run locked a criterion that ${lock.what} locks.\n${unknown[0]} ` +
        'has no check.');
    }
    // The place of each check: the folder of its repository below the top, '' for the run's
    // repository, and its Result file relative to that folder: of its step in the step
    // manifest in Verify, else of the targeted row of its path in the build plan.
    const places = placesOf(lock, table, steps, work.top);
    const filesIn = (folder) => new Set([...places.values()].filter((one) =>
      one.folder === folder && one.file).map((one) => path.posix.normalize(one.file)));
    const changed = steps ? lib.changesOf(work, null, [...filesIn('')])
      : lib.changesOf(work, plan);
    // Each further repository of the lock counts for a clean run too, with its paths under
    // .qory, and with no Result file of its checks.
    const further = [...new Set(lock.files.map((one) => one.folder).filter(Boolean))];
    const dirty = further.flatMap((folder) => secondRuns.dirtyOf(path.join(work.top, folder),
      io.env, folder.split('/').slice(2).join('/'),
      again ? 'run locked --second-run' : 'run locked', filesIn(folder)));
    let record = newRecord(lib.artifactFolder(io));
    const values = secrets.secretValues(io.env);
    const base = {
      verb: 'run', kind: 'locked', run_id: starts.runId(io, 'run locked'),
      session: rewrites.numberOf(io.env),
      top: secrets.shown(fs.realpathSync(work.top), values), criteria,
      lock: lock.version.number, commit: work.commit,
      clean: changed.length === 0 && dirty.length === 0 && !work.excluded,
      build_plan: plan ? plan.version
        : (isObject(lock.data) && isObject(lock.data.build_plan) &&
          lock.data.build_plan.version) || null,
      at: new Date().toISOString(), ...(again ? { second_run: true } : {}),
    };
    // Every red before the checks run, and each red of a check with no result, exits 1.
    let done = finish(io, record, base);
    const where = `on ${short(work.commit)}${changed.length || dirty.length
      ? ' with uncommitted changes' : ''}`;
    const none = `Ran no ${again ? 'locked check again' : 'locked check'} ${where}.`;
    if (work.excluded) return done('red', [work.excluded.split('\n')], none, {}, true);
    if (lock.differs) {
      return done('red', [`Pull ${lock.what} again: the stored ${def.main} differs from ` +
        'index.json.'], none, {}, true);
    }
    const problems = changedFiles(io, def, lock, 'run locked again', 'run locked');
    if (problems.length) {
      return done('red', problems, `Ran no locked check ${where}: ` +
        `${plural(problems.length, 'finding')} on the files of ${lock.what}.`, {}, true);
    }
    // The Result files of the checks by the folder of their repository, which the second run
    // leaves out of the files of the change and of its copy.
    const outputs = new Map([...new Set([...places.values()].map((one) => one.folder))]
      .map((folder) => [folder, filesIn(folder)]));
    // The second run finds the folders and the changed files first, so that its record has the
    // bases also when no check runs again.
    const folders = again ? secondRuns.layout(io, { top: work.top, lock, commits: again.commits,
      kept: secondRuns.manifestOf(lock).kept, results: outputs,
      record: record.id,
      topFolder: Boolean(steps), locked: steps ? secondRuns.lockBases(lock) : null }) : null;
    // Each record of the second run from here on has the bases that it read, which matrix
    // computes again from the run's start.
    if (again) {
      Object.assign(base, { bases: folders.map((repo) => ({ folder: repo.folder,
        commit: repo.base || null })) });
    }
    // A check whose row has a command and no Result file in the checkout stops the call.
    if (!steps && [...places.values()].some((one) => one.command && !one.file)) {
      return done('red', [['Set the Result file of targeted in the build plan to a path in the ' +
        'checkout, then push it.', 'Without it no test of a locked check counts, so the ' +
        'check is red.']], none, {}, true);
    }
    if (limit.problem) {
      return done('red', limitFindings(limit), `Ran no locked check ` +
        `${where}: its time limit is unknown, so the check is red.`,
      { limit_source: limit.source }, true);
    }
    const minutes = limit.minutes[KINDS.locked];
    const guarded = (body) => putBack.guard(io, guardedOf(io, plan, work.top, places), body);
    const checks = lock.data.checks.filter((check) => !criteria.length ||
      criteria.includes(check.criterion));
    if (!steps && !again && !further.length) {
      const prepare = () => guarded(() => prepareOnce(io, work.top, minutes, 'run locked',
        limit.minutes[FULL]));
      const asked = checks.map((one) => one.criterion);
      if (reuse(io, 'run locked', base, work, prepare, asked)) return 0;
      record = newRecord(lib.artifactFolder(io));
      done = finish(io, record, base);
    }
    const ran = { io, def, lock, record, places, outputs, minutes, full: limit.minutes[FULL],
      values, steps, work, limited: limitOf(lock, steps, minutes, limit),
      serve: plan && appOf(io, plan) };
    if (again) return runAgain({ ...ran, work, where, folders, done });
    const { results, byCheck, swapped, lost } = steps ? readChecks(ran, 'first', checks)
      : guarded(() => runChecks(ran, work.top, checks));
    const after = steps ? {} : { clean_after: stays(io, work, plan) };
    const red = results.filter((one) => one.state !== 'green');
    const notRun = (reason) => red.filter((one) => one.reasons[0] === reason)
      .map((one) => one.criterion);
    const skipped = notRun(NOT_RUN);
    const unsafe = notRun(UNSAFE);
    // In a session of the step checks, a check that the lock has as already met must pass on
    // the start commit: its line says so when it passes, and when it does not, the writer
    // writes it again. Every other check must fail a test there: such a check prints no line,
    // and a green one prints the line to write it again. In Build and in Verify it is a check
    // as any other.
    const checking = !steps && rewrites.checking(lib.artifactFolder(io), io.env);
    const met = (at) => checking && checks[at].already_met === true;
    const ranAt = (one) => ![NOT_RUN, UNSAFE].includes(one.reasons[0]);
    const failedTest = (one) => one.state !== 'green' &&
      String(one.reasons[0]).startsWith(FAILED_TEST);
    const lines = results.flatMap((one, at) => {
      if (one.state === 'green') {
        if (met(at)) {
          return [`Keep the check of ${one.criterion}: it passed, and it is locked as already ` +
            'met on the start commit.'];
        }
        return checking ? [`Write the check of ${one.criterion} again: it did not fail on the ` +
          'start commit.'] : [];
      }
      if (!ranAt(one)) return [];
      if (met(at)) {
        return [[`Write the check of ${one.criterion} again: it is locked as already met and ` +
          'did not pass on the start commit.', ...byCheck[at].flat().slice(1)]];
      }
      return checking && failedTest(one) ? [] : byCheck[at];
    });
    // Each check that ran and did not fail with a failed test is a cause of the run: the writer
    // of the checks may write it again (lib/rewrites.cjs), in a session of the step checks
    // only. In Verify, qory ran the checks. A check that the lock has as already met is a
    // cause when it did not pass.
    if (checking) {
      rewrites.recordCall(lib.artifactFolder(io), io.env, results
        .filter((one, at) => ranAt(one) && (met(at) ? one.state !== 'green' : !failedTest(one)))
        .map((one) => one.criterion));
    }
    // With a check locked as already met, its line says how it went, and the last line counts
    // green and red as in Build.
    const failing = results.filter(failedTest).length;
    let told = `${results.length - red.length} green, ${red.length} red`;
    if (checking && !checks.some((one, at) => met(at))) {
      told = failing === results.length
        ? 'each failed a test, as a new check must before the build'
        : `${failing} failed a test, as a new check must, and ${results.length - failing} did not`;
    }
    return done(red.length || swapped.length ? 'red' : 'green',
      [...swapped, ...lines, ...notRunLines(skipped, unsafe)],
      `Ran ${plural(results.length, 'locked check')} of ${lock.what} ${where}: ${told}` +
      `${swapped.length ? `, and ${plural(swapped.length, 'finding')} on the files of ` +
      `${lock.what}` : ''}.`,
      { ...ran.limited, ...after, checks: results,
        ...(swapped.length ? { changed: swapped.flat() } : {}) },
      swapped.length > 0 || lost.some(Boolean), resultLines(filesOf(red)));
  }

  // guardedOf returns the places of guard for run locked: the checkout at top, and that of each
  // folder of places, a repository of a locked file.
  const guardedOf = (io, plan, top, places) =>
    [...new Set(['', ...[...places.values()].map((one) => one.folder)])].map((folder) => {
      const name = folder.startsWith(`${FOLDERS}/`) ? folder.slice(FOLDERS.length + 1)
        : folder || '.';
      return { top: path.join(top, folder), name, files: putBack.stepFiles(io, plan, name) };
    });

  // placesOf returns a Map from each check of lock to { folder, file, command, problem }:
  // folder is the folder of its repository below top, '' for the run's repository, as the
  // listed files of the lock have it. With steps, in Verify, file is the result_file of its
  // step in the step manifest. Else, with table, which returns the { version, commands,
  // fast } of the plan for that folder,
  // file is the Result file of the targeted row of its path relative to that folder, or null,
  // command that row's command filled with the path, or null, and problem the fix and the
  // cause of a path that checkRow of lib/plan.cjs picks no row for. A lock that differs from
  // index.json has no place.
  function placesOf(lock, table, steps, top) {
    const out = new Map();
    if (lock.differs || !isObject(lock.data) || !Array.isArray(lock.data.checks)) return out;
    const { results } = secondRuns.manifestOf(lock);
    const ids = secondRuns.stepIds(lock.data.checks);
    lock.data.checks.forEach((check, at) => {
      const listed = lock.files.find((one) => one.entry === check);
      const folder = listed ? listed.folder : '';
      if (steps) {
        out.set(check, { folder, file: results.get(ids[at]) || null, command: null,
          problem: null });
        return;
      }
      const got = table ? lib.checkRow(table(folder), check) : {};
      const file = got.row && got.row.resultFile
        ? runner.relative(path.join(top, folder), got.row.resultFile) : null;
      out.set(check, { folder, file, command: got.command || null, problem: got.problem || null });
    });
    return out;
  }

  // limitOf returns the members limit_minutes and limit_source of a record of the checks of
  // lock. In Verify, with steps set, they are the most minutes of a step in the step manifest
  // of the lock, which qory ran the steps with, and step_manifest; else minutes and the
  // source of limit, the settings.
  function limitOf(lock, steps, minutes, limit) {
    const given = [...secondRuns.manifestOf(lock).minutes.values()];
    return steps && given.length ? { limit_minutes: Math.max(...given),
      limit_source: 'step_manifest' } : { limit_minutes: minutes, limit_source: limit.source };
  }

  // The start of the finding of a locked check whose test failed (failed of lib/runner.cjs).
  const FAILED_TEST = 'Fix the code until ';
  // The first reason of a check that did not run.
  const NOT_RUN = 'not run: the call ran out of time';
  const UNSAFE = 'not run: a locked file changed during the call';

  // notRunLines returns the findings of the checks of skipped, which did not run because the
  // call ran out of time, and of unsafe, which did not run because a locked file changed.
  function notRunLines(skipped, unsafe) {
    return [...(skipped.length ? [[`Run locked again for ${cut(skipped.join(' '), 40)}, in ` +
      'fewer checks per call.', `${plural(skipped.length, 'check')} did not run: the call ran ` +
      `out of time, ${runner.RESERVE_MS / 1000} seconds before the cap of the Bash call.`]] : []),
    ...(unsafe.length ? [`Run locked again: ${plural(unsafe.length, 'check')} ` +
      'did not run, because a locked file changed during the call.'] : [])];
  }

  // readChecks judges checks, entries of the lock, from the results of pass, first or second,
  // in steps, the folder of the step results, and returns { results, byCheck, swapped, lost },
  // as runChecks does. The result of checks[i] is in <steps>/<pass>/<id>/, with the id of
  // secondRuns.stepIds. Each entry of results has the id as step and the SHA-256 of the
  // result.json that it judged as result_sha256, which matrix compares with the step
  // results. The hashes of the locked files come from read_only of each result.json: the file
  // of the check must be listed. swapped has every finding on them. Each check is red with no
  // result when the app of pass did not start (appStart of lib/runner.cjs). The limit of a
  // check is the minutes of its step in the step manifest, else minutes, its Result file the
  // result_file of that step, relative to the folder of the step's repository, which qory
  // copied, and its format the one that the lock has for the check.
  // A check whose Result file the commit under review has is red (committedOf), and so is a
  // check whose Result file git cannot look up, or whose step has a repository with no locked
  // file (foreignOf), with no result. A check whose install failed is red with no result, and
  // its entry has install_failed and the copy of its install.log as install_log.
  function readChecks({ io, lock, record, minutes, values, steps, work }, pass, checks) {
    const ids = new Map(secondRuns.stepIds(lock.data.checks)
      .map((id, at) => [lock.data.checks[at], id]));
    const { minutes: limits, results: files, repositories, install } =
      secondRuns.manifestOf(lock);
    const shown = (file) => secrets.shown(file, values);
    const installs = install.map((one) => ({ ...one, command: shown(String(one.command)) }));
    const app = appStart(steps, pass);
    const swapped = [];
    const byCheck = [];
    const lost = [];
    // A first line has the path of a file shortened, as lock --verify has it.
    const locked = lock.files.map((file) => {
      const full = shown(file.folder ? `${file.folder}/${file.path}` : file.path);
      // The manifest, and qory with it, names a repository as the lock names its folder.
      return { path: file.entry.path, entry: file.entry,
        repository: file.name !== undefined ? file.name : null,
        sha256: file.entry.sha256, shown: quote(full), brief: quote(secondRuns.brief(full)) };
    });
    const results = checks.map((check, place) => {
      const id = ids.get(check);
      const file = files.has(id) ? files.get(id) : '';
      const repository = repositories.get(id);
      const folder = typeof repository === 'string'
        ? homesOf(lock).get(repository) || `${FURTHER}/${repository}` : '';
      const full = folder ? `${folder}/${file}` : file;
      const foreign = foreignOf(lock, repository, file);
      const seen = committedOf(io.env, work, lock, full);
      const got = runner.readStep({ dir: path.join(steps, pass, id), place: `${pass}/${id}`,
        id, pass, criterion: check.criterion, resultFile: shown(full), format: check.format,
        plugin: io.plugin, committed: seen === true ? quote(secondRuns.brief(shown(full))) : null,
        unread: typeof seen === 'string' ? seen : null, foreign,
        minutes: limits.get(id), fromLock: true,
        what: lock.what,
        locked: locked.map((file) => ({ ...file, required: file.entry === check })),
        log: record.log(place), installs, installLog: record.log(`${place}-install`),
        secretsOf: () => values, app });
      byCheck[place] = got.findings;
      lost[place] = Boolean(got.unknown);
      swapped.push(...got.changed);
      return {
        criterion: check.criterion, path: shown(check.path), command: check.command,
        state: got.state, reasons: got.reasons, step: id, result_sha256: got.sha256,
        ...(got.noResult ? { no_result: true } : {}), ...(got.stopped ? { stopped: true } : {}),
        ...(got.installFailed ? { install_failed: true } : {}),
        ...(got.installLog ? { install_log: path.basename(got.installLog) } : {}),
        exit: got.result.exit, signal: got.result.signal,
        timed_out: Boolean(got.result.timedOut),
        ...(got.result.oomKilled ? { oom_killed: true } : {}),
        seconds: Math.round((got.result.ms || 0) / 1000),
        counts: got.counts && { tests: got.counts.tests, failed: got.counts.failed,
          skipped: got.counts.skipped },
        ...(got.log ? { log: got.log.split('/').pop() } : {}),
        ...(got.copy ? { result_file: path.basename(got.copy) } : {}),
      };
    });
    return { results, byCheck, swapped, lost };
  }

  // committedOf returns true when the commit under review of work has file, a Result file
  // below the top folder, or a link on a folder of its path, false when it has neither, and
  // the cause of a git fault as a text: a git ls-tree that fails, or a further repository
  // whose HEAD git cannot read. A file of the further repository of the lock whose folder has
  // it counts at the HEAD of that repository, and any other file at the commit of work. git
  // ls-tree of the file lists nothing for an absent file and descends through no link, so a
  // link such as out -> fake/, beside a committed fake/results.xml, is found by the mode
  // 120000 that git ls-tree lists for a folder of the path. The path is normalized first, with
  // no / at its end, so that a path with // or ./ has the folder of its further repository.
  function committedOf(env, work, lock, given) {
    const file = trimmed(given);
    const further = lock.files.map((one) => one.folder)
      .find((folder) => folder && file.startsWith(`${folder}/`));
    const top = further ? path.join(work.top, further) : work.top;
    const commit = further ? git.head(top, env) : work.commit;
    if (!commit && further) {
      return `The HEAD of ${further.split('/').slice(2).join('/')} could not be read`;
    }
    if (!commit) return false;
    // list returns the entries of git ls-tree of paths at commit, or the cause of its failure.
    const list = (paths) => {
      const ran = git.git(top, ['ls-tree', '-z', commit, '--', ...paths], { env });
      // spawnSync sets error only with a null status, which did not finish covers.
      if (ran.status !== 0) {
        return `git ls-tree on ${commit.slice(0, 12)} ${ran.status === null ? 'did not finish'
          : `exited ${ran.status}`}`;
      }
      return ran.stdout.split('\0').filter(Boolean);
    };
    const rel = further ? file.slice(further.length + 1) : file;
    const entries = list([rel]);
    if (typeof entries === 'string') return entries;
    if (entries.length) return true;
    const parts = rel.split('/');
    const folders = parts.slice(0, -1).map((part, at) => parts.slice(0, at + 1).join('/'));
    if (!folders.length) return false;
    const listed = list(folders);
    if (typeof listed === 'string') return listed;
    return listed.some((entry) => entry.startsWith('120000 '));
  }

  // trimmed returns file, a Result file of the step manifest, normalized and with no / at its
  // end.
  const trimmed = (file) => path.posix.normalize(file).replace(/\/+$/, '');

  // foreignOf returns the cause of a step of the step manifest, of the repository repository
  // and the Result file file, relative to the folder of that repository, that the lock has no
  // locked file of the repository for, or null: a step whose repository is no repository of a
  // locked file, or a step of the run's repository whose Result file lies below the folder of the
  // further repositories or of the change requests, and in no folder of a locked file. The lock
  // writes no such step, so qory ran one of a manifest that no lock wrote.
  function foreignOf(lock, repository, file) {
    const folders = lock.files.map((one) => one.folder).filter(Boolean);
    // A name matches byte for byte, as manifestProblem of the lock type compares it.
    const names = homesOf(lock);
    if (typeof repository === 'string') {
      return names.has(repository) ? null
        : `Its step runs in ${repository}, and no locked file has that repository`;
    }
    const at = trimmed(file);
    if (HOMES.some((one) => at.startsWith(`${one}/`)) &&
      !folders.some((one) => at.startsWith(`${one}/`))) {
      return `${file} lies in no repository of a locked file`;
    }
    return null;
  }

  // runChecks runs checks, entries of the lock, in the folder cwd, a checkout whose locked
  // files it hashes, and returns { results, byCheck, swapped, lost }: the entry of each check
  // for the record, the findings of each check that ran by its place in results, the findings
  // on the locked files of a change during the call, and by place, whether a check has no
  // result. All checks of the call share the time
  // before the cap of the Bash call: a check that the call has no time left for does not run,
  // and is red. places has the place of each check, as placesOf returns it: each check runs
  // in the folder of its repository below cwd, with the command of its targeted row, and is
  // judged by the Result file of that row in that folder. With serve, the app of the build
  // plan runs in cwd for the checks (withApp).
  function runChecks({ io, def, lock, record, places, minutes, full, values, serve }, cwd,
    checks) {
    const { changedFiles } = lib.lockReader;
    const at = { ...io, cwd };
    const cap = runner.capOf(io);
    // changes returns the findings on files, listed files of the lock, that changed during the
    // call: every file was as in the lock before it.
    const changes = (files) => changedFiles(at, def, { ...lock, files }, 'run locked again',
      'run locked', (file) => `Fix the code that changes ${file} during the check.`);
    // otherCommand returns the finding of a check whose command of the lock is not command,
    // the one of its place, null when its place has none: such a check does not run.
    const otherCommand = (check, { command, problem }) => {
      const shown = (text) => secrets.shown(String(text), values);
      if (problem) {
        return [problem[0], `${problem[1].replace(/\.$/, '')}, so the check did not run.`];
      }
      let cause = `The targeted row of ${brief(shown(check.path))} has no command`;
      if (command !== null) {
        const [has, want] = quoteBoth(shown(check.command), shown(command));
        cause = `The lock has ${has}, not ${want}`;
      }
      return [`Lock the check of ${check.criterion} with the command of its targeted row in the ` +
        'build plan.', `${cause}, so the check did not run.`];
    };
    let swapped = [];
    const byCheck = [];
    // lost[place] is true for a check with no result: one that did not run, or whose run
    // gave none.
    const lost = checks.map(() => true);
    const results = withApp(io, serve, cwd, minutes, 'run locked', (env) => checks.map((check,
      place) => {
      const notRun = (reason) => ({ criterion: check.criterion,
        path: secrets.shown(check.path, values), command: check.command, state: 'red',
        reasons: [reason] });
      if (swapped.length) return notRun(UNSAFE);
      const where = places.get(check);
      if (check.command !== where.command) {
        const finding = otherCommand(check, where);
        byCheck[place] = [finding];
        return { ...notRun(finding[0]), reasons: finding };
      }
      if (Date.now() >= cap) return notRun(NOT_RUN);
      swapped = changes(lock.files.filter((one) => one.entry === check));
      if (swapped.length) return notRun(UNSAFE);
      const got = runner.locked({ cwd: path.join(cwd, where.folder), criterion: check.criterion,
        command: where.command, resultFile: where.file, format: check.format, minutes,
        log: record.log(place), env, minuteMs: io.minuteMs, cap, proc: io.proc,
        memoryEvents: io.memoryEvents, plugin: io.plugin });
      byCheck[place] = got.findings;
      lost[place] = Boolean(got.unknown);
      return {
        criterion: check.criterion, path: secrets.shown(check.path, values),
        command: check.command, state: got.state, reasons: got.reasons,
        exit: got.result.exit, signal: got.result.signal,
        timed_out: Boolean(got.result.timedOut),
        ...(got.result.oomKilled ? { oom_killed: true } : {}),
        seconds: Math.round((got.result.ms || 0) / 1000),
        counts: got.counts && { tests: got.counts.tests, failed: got.counts.failed,
          skipped: got.counts.skipped },
        log: got.log.split('/').pop(),
        ...(got.copy ? { result_file: path.basename(got.copy) } : {}),
      };
    }), cwd, full);
    // A change during the last check, or by a process that it left, shows only at the end.
    if (!swapped.length) {
      swapped = changes(lock.files);
    }
    return { results, byCheck, swapped, lost };
  }

  // runAgain runs the second run, after the checks of the call passed the tests of runLocked: it
  // compares each locked check with the newest first run of the lock on the commit, in a copy
  // of the checkout made by lib/second-run.cjs. Each check runs again only when the copy
  // differs from the checkout in a check folder; then every check runs, because a file beside
  // one check can change the result of another. The temporary folder of the copy is removed
  // at the end of the call, also when it fails. In Verify, with steps set, no copy is made:
  // each check of put_back.steps of the step manifest of the lock is judged from its second
  // result in the step results, and every other check did not run again. A second result that
  // qory stopped, or that is missing or unreadable, is no result.
  // shortcut: a call that a signal stops leaves its temporary folder; remove old ones at the
  // start of a call when a machine keeps many.
  // shortcut: a cache that the first run writes outside the check folders reaches the copy,
  // and a dependency that has the absolute path of the checkout reads the checkout; give each
  // run a new checkout when such a case gives a false result.
  function runAgain({ io, lock, record, work, where, folders, done, ...ran }) {
    const values = ran.values;
    const shown = (file) => secrets.shown(file, values);
    const runId = starts.runId(io, 'run locked --second-run');
    const first = secondRuns.firstRun(lib.artifactFolder(io), lock.number, work.commit, runId);
    const extra = { ...ran.limited, ...(first ? { first: first.id } : {}) };
    // stop ends the call with no check run: no Tests criterion can be proved, for reason.
    // A call with no result exits 1: a stop, a check with no state, a file of binaryLines,
    // which the copy cannot have as on its base, or a changed locked file.
    const stop = (finding, last) => done('red', [finding], last,
      { ...extra, not_run: [].concat(finding).at(-1) }, true);
    if (!first) {
      return stop(['Run run locked with no criterion first, then run locked --second-run again.',
        `The newest record of run locked of ${lock.what} ${where} is no clean run of every ` +
        'check, so no check ran a second time.'], `Ran no locked check again ${where}.`);
    }
    const problem = folders.find((repo) => repo.problem);
    if (problem) return stop(problem.problem, `Ran no locked check again ${where}.`);
    const full = (repo, file) => shown(repo.folder ? `${repo.folder}/${file}` : file);
    const entryOf = (repo, one) => ({ repo, checks: one.checks, untracked:
      one.status === 'untracked', deleted: one.status === 'D', path: full(repo, one.path) });
    // A committed or uncommitted change comes before an untracked file, such as a cache that
    // a runner writes beside its tests, so that a finding names a change of the work first.
    const back = folders.flatMap((repo) => repo.files.filter((one) => one.put_back)
      .map((one) => entryOf(repo, one))).sort((a, b) => a.untracked - b.untracked);
    const binary = folders.flatMap((repo) => repo.files.filter((one) => one.binary &&
      one.where === 'check').map((one) => entryOf(repo, one)));
    // A file that changes how git writes the copy, in a check folder or a folder above.
    const config = folders.flatMap((repo) => repo.files.filter((one) => one.tree_config)
      .map((one) => entryOf(repo, one)));
    // A file that the review copy lacks, other than a binary file of a check folder, which has
    // its line.
    const unread = folders.flatMap((repo) => repo.files.filter((one) => one.unread &&
      !(one.binary && one.where === 'check')).map((one) => entryOf(repo, one)));
    // beside returns the entries of list in the check folder of check: the folder of its
    // file, in the same repository, as layout found it by real path.
    const beside = (check, list) => {
      const near = lock.files.filter((one) => one.entry === check);
      return list.filter((one) => near.some((file) => file.folder === one.repo.folder &&
        one.checks.includes(secondRuns.folderOf(path.posix.normalize(file.path)))));
    };
    const firstOf = (check) => first.checks.find((one) => isObject(one) &&
      one.criterion === check.criterion && one.path === shown(check.path));
    const checks = lock.data.checks;
    const base = folders[0].base;
    // A first line has its path shortened, so that it keeps its fix within 100 characters,
    // and a line after the cause has the path whole when it is shortened.
    const whole = (line, file) => (line.includes(secondRuns.printable(file)) ? []
      : [`The path is ${secondRuns.printable(file)}.`]);
    const linesOf = (list, text) => checks.flatMap((check) => beside(check, list).map((one) => {
      const line = secondRuns.fit((file) => text(file, check.criterion, one.deleted), one.path);
      return [line, ...whole(line, one.path)];
    }));
    const binaryLines = [...linesOf(binary, secondRuns.binaryText),
      ...linesOf(config, secondRuns.configText), ...linesOf(unread, secondRuns.unreadText)];
    // configOf returns the members of the record of check for the files of config and of
    // unread beside it.
    const configOf = (check) => {
      const near = beside(check, config);
      return { tree_config: near.map((one) => one.path),
        tree_config_deleted: near.filter((one) => one.deleted).map((one) => one.path),
        unread: beside(check, unread).map((one) => one.path) };
    };
    if (!back.length && !ran.steps) {
      const results = checks.map((check) => ({ criterion: check.criterion,
        path: shown(check.path), command: check.command, ran: false, put_back: [],
        binary: beside(check, binary).map((one) => one.path), ...configOf(check) }));
      return done(binaryLines.length ? 'red' : 'green', binaryLines,
        `Ran no locked check again ${where}: no file beside the checks differs from ` +
        `${folders.length > 1 ? 'its base commit' : short(base)}.`, { ...extra, checks: results },
      binaryLines.length > 0);
    }
    const got = ran.steps ? readAgain({ io, lock, record, work, ...ran }, checks)
      : copyAndRun({ io, lock, record, folders, ...ran }, checks);
    const results = got.results.map((one, at) => {
      const fields = { binary: beside(checks[at], binary).map((entry) => entry.path),
        ...configOf(checks[at]) };
      if (one.ran === false) return { ...one, ...fields };
      const near = new Set(beside(checks[at], back));
      // Each change of the work first, then each untracked file; in each, those beside the
      // check first.
      const ordered = [...back].sort((a, b) => a.untracked - b.untracked ||
        near.has(b) - near.has(a));
      return { ...one, ran: true, put_back: ordered.map((entry) => entry.path), ...fields };
    });
    const before = (one) => firstOf(checks[results.indexOf(one)]);
    const again = results.filter((one) => one.ran);
    // A check with no result in either run, as when the app ended, has nothing to compare.
    const noState = again.filter((one) => one.timed_out || one.oom_killed || one.no_result ||
      one.reasons[0] === NOT_RUN || one.reasons[0] === UNSAFE || !before(one) ||
      before(one).no_result || before(one).oom_killed);
    const differs = again.filter((one) => !noState.includes(one) &&
      one.state !== before(one).state);
    // In Verify a result can differ with no file put back.
    const putBack = differs.map((one) => {
      const line = one.put_back.length ? secondRuns.fit((file) => secondRuns.putBackText([file,
        ...one.put_back.slice(1)], one.criterion), one.put_back[0])
        : secondRuns.putBackText([], one.criterion);
      return [line, `Locked check ${one.criterion} is ${before(one).state} on ` +
        `${short(work.commit)} and ${one.state} with each file beside the checks as on its ` +
        'base commit, where a file that the base lacks is removed.',
      ...(one.put_back.length ? whole(line, one.put_back[0]) : [])];
    });
    // A first run that ran out of memory has its cause in its record.
    const slow = results.flatMap((one, at) => (one.timed_out || one.oom_killed || one.no_result
      ? got.byCheck[at] : one.ran && before(one) && before(one).oom_killed
        ? [before(one).reasons] : []));
    const notRun = (reason) => again.filter((one) => one.reasons[0] === reason)
      .map((one) => one.criterion);
    const same = again.length - differs.length - noState.length;
    return done(differs.length || noState.length || binaryLines.length || got.swapped.length
      ? 'red' : 'green',
    [...got.swapped, ...putBack, ...binaryLines, ...slow,
      ...notRunLines(notRun(NOT_RUN), notRun(UNSAFE))],
    `Ran ${plural(again.length, 'locked check')} again ${where} with ` +
      `${plural(back.length, 'file')} put back: ${same} same, ${differs.length} different` +
      `${noState.length ? `, ${noState.length} with no result` : ''}.`,
    { ...extra, put_back: back.map((one) => one.path), checks: results,
      ...(got.swapped.length ? { changed: got.swapped.flat() } : {}) },
    noState.length > 0 || binaryLines.length > 0 || got.swapped.length > 0,
    resultLines(filesOf([...differs, ...noState].filter((one) => one.state !== 'green'))));
  }

  // copyAndRun runs checks again in a copy of the checkout with each file of folders that the
  // second run puts back as on its base commit, and removes the copy, also when a check fails.
  function copyAndRun({ io, lock, record, folders, ...ran }, checks) {
    const copy = secondRuns.makeCopy(io, folders, ran.outputs);
    try {
      copy.fill();
      return runChecks({ io, lock, record, ...ran }, copy.folder, checks);
    } finally {
      // An error of the removal is one line, and an error of the copy or the checks stays.
      const left = secondRuns.removeCopy(copy.folder);
      if (left) io.err.write(`${left}\n`);
    }
  }

  // readAgain judges each check of checks whose step id is in put_back.steps of the step
  // manifest of lock from its second result in the step results, as readChecks does, and
  // returns { results, byCheck, swapped } with an entry for each check of checks: ran false
  // for a check that did not run again.
  function readAgain(ran, checks) {
    const { again } = secondRuns.manifestOf(ran.lock);
    const ids = secondRuns.stepIds(ran.lock.data.checks);
    const listed = checks.filter((check) => again.has(ids[ran.lock.data.checks.indexOf(check)]));
    const got = readChecks(ran, 'second', listed);
    return { swapped: got.swapped,
      byCheck: checks.map((check) => (listed.includes(check)
        ? got.byCheck[listed.indexOf(check)] : [])),
      results: checks.map((check) => (listed.includes(check)
        ? got.results[listed.indexOf(check)] : { criterion: check.criterion,
          path: secrets.shown(check.path, ran.values), command: check.command,
          step: ids[ran.lock.data.checks.indexOf(check)], ran: false, put_back: [] })) };
  }

  return {
    run: {
      usage: ['run targeted [<path>... | --row <n>] [--inputs <path> [--folder <name>]] ' +
        '[--artifacts <folder>] [--start] [--failed <path>]...',
        'run lint | run types | run build [--inputs <path> [--folder <name>]] ' +
        '[--artifacts <folder>] [--start]',
        'run locked [<criterion>...] [--second-run] [--inputs <path>] [--artifacts <folder>]'],
      args: (io, kind, given) => {
        const { values: failed, rest: all } = takeAll(given, '--failed');
        if (!failed.every((one) => typeof one === 'string' && lib.isTestPath(one))) {
          return 'Give each --failed the path of a test file that a CI log names as failed.';
        }
        if (failed.length && (kind !== 'targeted' || all.includes('--start') ||
          all.includes('--folder'))) {
          return 'Give --failed only to run targeted, with no --start and no --folder.';
        }
        const { value: number, rest: others } = takeValue(all, '--row');
        if (number !== undefined && kind !== 'targeted') return 'Give --row only to run targeted.';
        if (number === null || (number !== undefined && !ROW.test(number))) {
          return 'Give --row once, with the number of a targeted row, from 1.';
        }
        const { value: folder, rest } = takeValue(others, '--folder');
        if (folder === null || (folder !== undefined && !FOLDER_NAME.test(folder))) {
          return 'Give --folder once, with the name of a folder of the run.';
        }
        if (folder !== undefined && kind === 'locked') return 'Give run locked no --folder.';
        const { inputs, rest: other } = takeInputs(rest);
        if (folder !== undefined && inputs === undefined) {
          return 'Give --folder with --inputs <path>.';
        }
        const { value: artifacts, rest: more } = takeValue(other, '--artifacts');
        const { again, rest: paths } = takeAgain(more.filter((one) => one !== '--start'));
        if (inputs === null) return INPUTS_USAGE;
        if (artifacts === null) return ARTIFACTS_USAGE;
        if (again === null) return 'Give --second-run once.';
        if (again && kind !== 'locked') return 'Give --second-run only to run locked.';
        if (again && paths.length) {
          return 'Give run locked --second-run no criterion: it runs every locked check again.';
        }
        if (number !== undefined && paths.length) {
          return 'Give run targeted paths or --row <n>, not both.';
        }
        return args(io, kind, paths);
      },
      run: (io, kind, given) => {
        const { values: failed, rest: all } = takeAll(given, '--failed');
        const { value: number, rest: others } = takeValue(all, '--row');
        const { value: folder, rest } = takeValue(others, '--folder');
        const { inputs, rest: other } = takeInputs(rest);
        const { value: artifacts, rest: more } = takeValue(other, '--artifacts');
        const { set: atStart, rest: left } = takeFlag(more, '--start');
        const { again, rest: paths } = takeAgain(left);
        return run(io, kind, paths, inputs, artifacts, again, folder, atStart,
          number && Number(number), failed);
      },
    },
  };
};

module.exports.INPUTS_USAGE = INPUTS_USAGE;
