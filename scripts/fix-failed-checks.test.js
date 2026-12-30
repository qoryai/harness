// Tests of the workflow fix-failed-checks: what its skill makes the session do, the texts of its
// points, and its git commands around the verb scope on a checkout.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const MODULES = path.join(__dirname, '../modules');
const CORE = path.join(MODULES, 'core/skills/running-a-workflow');
const { main } = require(path.join(CORE, 'checks.cjs'));
const { pointCheck } = require(path.join(CORE, 'types/points.cjs'));
const { watch } = require('./first-line.js');
const homes = require('./composed-home.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fix-failed-checks-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const skill = (name) => fs.readFileSync(path.join(MODULES, 'software-factory/skills',
  `workflow-${name}`, 'SKILL.md'), 'utf8');
const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
const WORKFLOW = skill('fix-failed-checks');
const FLAT = oneLine(WORKFLOW);

// section returns the text of the ## section of WORKFLOW with that title, on one line.
function section(title) {
  const found = WORKFLOW.split(/\n(?=## )/).find((one) => one.startsWith(`## ${title}\n`));
  assert.ok(found, `no section ${title}`);
  return oneLine(found);
}

// inOrder asserts that each phrase is in text, after the phrase before it.
function inOrder(text, ...phrases) {
  let at = -1;
  for (const phrase of phrases) {
    const next = text.indexOf(phrase, at + 1);
    assert.ok(next > at, `not in order: ${phrase}`);
    at = next;
  }
}

let folders = 0;
const fresh = (name) => {
  const dir = path.join(tmp, `${name}-${++folders}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const write = (dir, file, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), typeof text === 'string' ? text : JSON.stringify(text));
};

// call runs the checks script in cwd, from the home of a session of fix-failed-checks.
const home = fresh('home');
homes.runHome(home, { workflow: { name: 'fix-failed-checks' } });
const plugin = homes.pluginAt(home, homes.linkPlugin(fresh('plugin')));
const call = (cwd, root, ...argv) => callWith({}, cwd, root, ...argv);
// callWith is call with the further members io of the call, such as spawn.
function callWith(io, cwd, root, ...argv) {
  let out = '';
  let err = '';
  const first = watch();
  const status = main(argv, {
    out: { write: (chunk) => { out += chunk; } },
    err: { write: (chunk) => { err += chunk; } },
    cwd, artifacts: [root], plugin, firstLine: first.firstLine, ...io,
  });
  first.check(status, err);
  return { status, out: out + err };
}

// ---- What the session does --------------------------------------------------------------------

test('the skill loads the shared skills and starts the explorer and the developer', () => {
  assert.match(WORKFLOW, /\nname: workflow-fix-failed-checks\ndescription: "/);
  assert.match(WORKFLOW, /\nThis workflow requires subagents\.\n/);
  assert.deepEqual([...new Set(WORKFLOW.match(/\$\{qory:[^}]+\}/g))].sort(), [
    '${qory:agents/developer}', '${qory:agents/explorer}',
    '${qory:skills/run-artifacts}', '${qory:skills/running-a-software-workflow}',
    '${qory:skills/running-a-workflow}']);
});

test('the failed checks come from the event notes, and their commands from the repository', () => {
  inOrder(section('The order of the run'), 'run `checks.cjs logs` in place of `<qory> ' +
    'work-item show`', 'When it exits with 3, do as when `work-item show` fails.',
  'with no open note',
    'With no build plan, the calls of step 4 run the commands of qory.yaml.',
    'start the explorer', 'the line of the open note, quoted', 'Which commands does the job of ' +
    'each failed check of these lines run, also inside a script', 'With a log, add the absolute ' +
    'path of each and the question: "Which tests does each log name as failed, in which file of ' +
    'this repository, with which message?', 'For each check of the note, ' +
    'take from the report each command that its job runs, and for a script that no line below ' +
    'covers as a whole, each command inside it.', 'Leave out those that only prepare the job or store its ' +
    'results, such as an install or an upload.', 'Type no command of the report.',
    'Run each call once', 'Do "A failure in a log", then "A check" for each check with a red ' +
    'call', 'and for each with a green log call', 'Do "A check that stays ' +
    'failing" for each other check, then do "The end".');
});

// Catches: a run whose time goes to a suite that the failed job does not run, and a Fast track
// whose full suite runs as a row of the proposal, with the 5 minutes of the targeted checks.
test('a command gets the call of the first line that fits, and no other call stands in for it', () => {
  inOrder(section('The order of the run'), 'The first line that fits a command gives its calls',
    'It is `lint`, `types` or `build` of `commands` in `qory` of `<inputs>`, or does the same ' +
    'check: `run <kind>`.', 'On the Fast track or with no build plan, it is `test` of ' +
    '`commands`, or runs the same tests: `run targeted` with no path.', 'It runs tests: ' +
    '`run targeted --row <n>`, once for each `targeted` row of `## Commands` that runs them. ' +
    '`<n>` counts only the `targeted` rows, from 1.', 'When the report has the file in `.` of ' +
    'each failed test of the check\'s log, add `--failed \'<path>\'` for each of these files',
  'or none when one of them lacks a log or a file.', 'Any other command has no call, and no ' +
    'other call stands in for it.');
  inOrder(section('A check'), 'run the calls of the check again. When each is green',
    'its calls, and quoted, each line that its red calls printed', 'Run the calls of the check');
});

// Catches: a test that the local call has red and CI does not run, which sets a right fix aside
// and keeps the failed tests of the log from their run alone.
test('a call that was red before the fix for other tests than the log names is no red call', () => {
  inOrder(section('The order of the run'), '5. Run each call once, before any change: with ' +
    '`--failed`, the later calls compare with this one.');
  assert.ok(section('A failure in a log').includes('For each check with no call that is red'));
  // The checkout has two test files: tests/old.js fails with every code, and tests/list.js by src/a.js.
  const dir = fresh('before');
  const root = fresh('before-artifacts');
  const store = fresh('before-store');
  const git = (...argv) => childProcess.execFileSync('git', ['-c', 'user.name=q', '-c',
    'user.email=q@x', ...argv], { cwd: dir, encoding: 'utf8' }).trim();
  write(dir, '.gitignore', '/out/\n');
  write(dir, 'src/a.js', 'module.exports = 2;\n');
  write(dir, 'run.js', `const fs = require('fs');
const files = process.argv[2] ? process.argv.slice(2) : ['tests/old.js', 'tests/list.js'];
const bad = (file) => file === 'tests/old.js' || require('./src/a.js') !== 1;
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/junit.xml', '<testsuite>' + files.map((file) => '<testcase name="t" file="' + file +
  '">' + (bad(file) ? '<failure message="no build"/>' : '') + '</testcase>').join('') + '</testsuite>');
process.exitCode = files.some(bad) ? 1 : 0;
`);
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'start');
  const at = git('rev-parse', 'HEAD');
  write(store, 'build-plan/main/v1/build-plan.md', PLAN.replace('| targeted | `true {path}` |',
    '| targeted | `node run.js` |'));
  write(store, 'index.json', { artifacts: [{ type: 'build-plan', name: 'main',
    approved_version: null, newest_version: 1, versions: [{ id: 'av_1', number: 1 }] }] });
  const mine = fresh('before-home');
  homes.runHome(mine, { workflow: { name: 'fix-failed-checks' }, start_artifacts: store,
    start_commits: [{ path: dir, commit: at }] });
  const from = homes.pluginAt(mine, homes.linkPlugin(fresh('before-plugin')));
  write(mine, 'bin/qory', `#!/bin/sh\necho '${store}'\n`);
  fs.chmodSync(path.join(mine, 'bin/qory'), 0o755);
  const run = (...failed) => callWith({ plugin: from, env: { ...process.env, QORY_RUN_ID: 'run_1',
    QORY_RUN_REPOSITORIES: 'web', PATH: `${mine}/bin:${process.env.PATH}` } }, dir, root, 'run', 'targeted', '--row', '1',
  '--inputs', path.join(mine, 'inputs.json'), ...failed.flatMap((one) => ['--failed', one])).out;
  write(root, '.reports/failed-checks/1.log', 'FAIL tests/list.js');
  assert.match(run('tests/list.js'), /: red, 2 tests, 1 failed as before\.\n$/);
  write(dir, 'src/a.js', 'module.exports = 1;\n');
  const fixed = run('tests/list.js');
  assert.match(fixed, /: green, 2 tests, 1 failed as before\.\n$/);
  assert.match(fixed, /^Red before the fix, so these do not count:\n {2}"tests\/old\.js": no build$/m);
  assert.match(run(), /: red, 2 tests\.\n$/);
});

// Catches: a developer that is started for a call with no result, one that is not started for a
// failed test because a line names a limit, and a wrong number that ends the run.
test('a call that timed out starts no developer, and a wrong number gets one more call', () => {
  inOrder(section('The order of the run'), 'When it says that the table lacks the number, take ' +
    'the right one from its lines, and run that call once. With any other 2 or 3, end as ' +
    '"Failures" lists.', 'A call timed out when it exits with 1 and says that it ran past its ' +
    'limit, or that the script stopped it before the cap of the Bash call.', '"A check" for ' +
    'each check with a red call and none that timed out,', 'in the order of the note.',
  'A command with no call changes nothing there: the calls alone show whether the check is ' +
    'fixed.');
  // The words of the two stops, as run prints them.
  const runner = fs.readFileSync(path.join(MODULES, 'software-factory/skills',
    'running-a-software-workflow/lib/runner.cjs'), 'utf8');
  assert.match(runner, /`It ran past its limit of \$\{minutes\} minutes/);
  assert.match(runner, /`The script stopped it \$\{[^}]+\} seconds before the cap of the ` \+\n\s*'Bash call\.'/);
});

test('the rules name no forge, vendor, language or tool that runs checks', () => {
  assert.doesNotMatch(FLAT, /\b(github|gitlab|bitbucket|gitea|jenkins|circleci|buildkite|travis|actions|CI|gh|pull requests?|npm|pnpm|yarn|node|python|go test|ruby|java|typescript|javascript|rust|eslint|vitest|jest|aws)\b/i);
});

// No note names its change request yet, so the open note is of the working folder.
test('the open note is of the working folder', () => {
  assert.doesNotMatch(FLAT, /change_ref|change_requests|another folder/);
});

// After two pushes whose checks failed, the older note names checks that ran before the newer
// ones: a check of it that passes now, when the run would run it, is no work. The run takes the
// newest note alone. Its event.key is the head commit that the checks failed on (integrations
// work-item-events.schema.json, key; the run API sends it as the note's event.key), and the
// note is open only while that commit is the head of the change. No time decides it: Qory
// Apiary keeps a note that arrives during a session open for the next one.
test('the newest checks_failed note is open only while its key is the head of the change', () => {
  const open = section('The open note');
  inOrder(open, 'The run takes the newest note of `work-item show` whose `kind` is `event` and ' +
    'whose `event.kind` is `change.checks_failed`.', 'The note is open when its `event.key` is ' +
    'the commit that `git rev-parse HEAD` prints in `.` in step 1: with another key, the ' +
    'change has moved on.');
  assert.doesNotMatch(open, /`at`|last `passed`|artifact pull verdict/);
  const order = section('The order of the run');
  assert.doesNotMatch(order, /every open note|each open note|oldest first|open notes/);
  inOrder(order, 'with no open note', 'the line of the open note, quoted');

  // openNote follows the section: the newest checks_failed note of notes, oldest first as
  // work-item show prints them, when its event.key is the head that the command prints in dir.
  const command = /`(git rev-parse HEAD)` prints in `\.`/.exec(FLAT)[1];
  const dir = fresh('head');
  const who = 'GIT_AUTHOR_NAME=q GIT_AUTHOR_EMAIL=q@x GIT_COMMITTER_NAME=q GIT_COMMITTER_EMAIL=q@x';
  const sh = (line) => childProcess.spawnSync('/bin/sh', ['-c', `export ${who}; ${line}`],
    { cwd: dir, encoding: 'utf8' }).stdout.trim();
  const openNote = (notes) => {
    const newest = notes.filter((one) => one.kind === 'event' &&
      one.event.kind === 'change.checks_failed').at(-1);
    return newest && newest.event.key === sh(command) ? newest : null;
  };
  const note = (key, text, at) => ({ id: null, kind: 'event', note: text, at,
    event: { kind: 'change.checks_failed', key } });
  write(dir, 'a.txt', 'start\n');
  sh('git init -q -b main && git add -A && git commit -qm start');
  const first = sh('git rev-parse HEAD');
  // A live note on the current head is open; an older note beside it counts for nothing.
  const older = note('a'.repeat(40), 'Checks failed: lint.', '2026-11-25T09:00:00Z');
  const live = note(first, 'Checks failed: unit tests.', '2026-11-25T10:00:00Z');
  assert.equal(openNote([older, live]), live);
  // A note of an older head is not open: the change moved on, and its head gets its own checks.
  write(dir, 'a.txt', 'fixed\n');
  sh('git commit -qam fix');
  assert.equal(openNote([older, live]), null);
  // A note that arrives during a session on the same head stays open for the next session, as
  // Qory Apiary keeps it, whatever its time: the next session takes it.
  const later = note(sh('git rev-parse HEAD'), 'Checks failed: build.', '2026-11-25T11:00:00Z');
  assert.equal(openNote([older, live, later]), later);
  assert.notEqual(first, later.event.key);
});

test('a check whose tests are all skipped is not fixed, and its point does not say that it passed', () => {
  // Catches: "passed when the run ran it" for a run in which no test ran.
  inOrder(section('A check'), 'a call of step 5 that is red or whose last line says "not run"',
    'do "A check that stays failing"');
  inOrder(section('A check that stays failing'), 'or says "not run": "<Check> fails, but the ' +
    'run could not run it."', 'at least one call, and each command with only green calls: ' +
    '"<Check> fails, but passed');
});

// A merge of the base in progress is no failed check to fix: it ends at once with a point.
// With no open note, nothing failed, and the run ends with a point too, never with passed.
test('a merge in progress and a run with no open note end with a point', () => {
  inOrder(section('The order of the run'), 'When `git rev-parse -q --verify MERGE_HEAD` prints ' +
    'a commit, end as "Points" lists with the one point "The change has a conflict with its ' +
    'base.", and with no open note with "No check failed on the change."', 'start the explorer');
  // The command prints a commit only while a merge is in progress.
  const command = /`(git rev-parse -q --verify MERGE_HEAD)`/.exec(WORKFLOW)[1];
  const dir = fresh('merge');
  const who = 'GIT_AUTHOR_NAME=q GIT_AUTHOR_EMAIL=q@x GIT_COMMITTER_NAME=q GIT_COMMITTER_EMAIL=q@x';
  const sh = (line) => childProcess.spawnSync('/bin/sh', ['-c', `export ${who}; ${line}`],
    { cwd: dir, encoding: 'utf8' });
  write(dir, 'a.txt', 'start\n');
  assert.equal(sh('git init -q -b main && git add -A && git commit -qm start').status, 0);
  const clean = sh(command);
  assert.deepEqual([clean.status, clean.stdout], [1, '']);
  write(dir, 'a.txt', 'base\n');
  assert.equal(sh('git checkout -qb base && git commit -qam base && git checkout -q main')
    .status, 0);
  write(dir, 'a.txt', 'change\n');
  assert.equal(sh('git commit -qam change').status, 0);
  assert.equal(sh('git merge -q base').status, 1);
  const merging = sh(command);
  assert.equal(merging.status, 0);
  assert.equal(merging.stdout.trim(), sh('git rev-parse base').stdout.trim());
});

test('the Fast track runs its full suite, and a row of the proposal only for other tests', () => {
  inOrder(section('The order of the run'), 'on the Fast track `## Commands` and the first two ' +
    'lines of `## Track` of the approved proposal.', 'On the Fast track', '`run targeted` with ' +
    'no path.', 'It runs tests: `run targeted --row <n>`');
});

// One attempt: the developer starts once, and a red check after it asks a member.
test('the developer starts once, and the fix stays inside the plan', () => {
  inOrder(section('A check'), 'Keep `<head>`', 'Start the developer once', 'Check its report',
    'Run the calls of the check, of each check that passed in step 5 of "The order of the run", ' +
    'and of each that a commit of this session fixed, each once.',
  'commit with the two commands of "The end"', 'scope --plan --inputs <inputs>',
  'off the Fast track, `checks.cjs lock --verify`', '`git reset -q <head>`, never with `--hard`',
  'With `blocked`, a call of step 5 that is red or whose last line says "not run", no change ' +
    'to commit, or a report on "Failed elsewhere:" that has for a path neither a red run with no ' +
    'delay and ten runs without the message, nor three runs, red with the delay, green with it ' +
    'and green without it, do "A check that stays failing".', 'A call is ' +
    'red when it exits with 1, when its last line says red, or for a log call when that line ' +
    'has "green only alone". A log call of step 5, or a run in the developer\'s report, is red ' +
    'too when its output in `<folder>/.reports/runs/` has a try that failed with the log\'s ' +
    'message.');
  assert.doesNotMatch(FLAT, /debugger|attempts?\b|second start/);
  // scope takes the id of no step here, and no build ledger is written.
  assert.doesNotMatch(FLAT, /scope (?:fix|deliverable):|step begin|checks\.cjs freeze/);
});

test('no fix is committed before the tests of its touched files ran', () => {
  // Catches: a fix of a lint, type or build check that is pushed with no test, a fix held back
  // for a test that fails without it too, and one that is pushed when no test could run.
  inOrder(section('A check'), 'Start the developer once', 'Add these lines: ``` Do "The tests of the ' +
    'touched files" of `running-checks` for each file that you change.', '7. When each is ' +
    'green, make the calls of "The tests of the touched files" of ' +
    '`running-a-software-workflow`, with `--inputs <inputs>`, but start no developer again. ' +
    'The calls of step 5 count: run no test file again that they ran.',
    'Red, and the fix is the cause: do ' +
    '"A check that stays failing".', 'Could not run: stop the run with a line, as "Failures" ' +
    'lists: "The run stopped at the tests of the fix, because <cause>." `<cause>` is "<what> ' +
    'could not run: <why, in one clause>" or "no test could run".', '8. Otherwise, also when a ' +
    'call of step 7 is red without the fix too, commit with the two commands of "The end"',
  'With 2 or 3 from a call outside step 7, end as "Failures" lists.');
  // The calls need the Check cells and the Files cells of the build plan.
  inOrder(section('The order of the run'), 'Read with `run-artifacts` the `## Deliverables` ' +
    'and `## Commands` of the newest build plan');
});

test('the session passes only with a fix and no check left failing', () => {
  // "A check" runs the same git add before its diff, so one sentence covers both.
  assert.ok(section('The end').includes('Before the `git add`, remove an untracked Result file ' +
    'of a check.'));
  inOrder(section('The end'), 'When this session made a commit, left no check failing and kept no ' +
    'point, run `<qory> run verdict passed` as the last command', 'Otherwise end as "Points" lists, with ' +
    'the points that you kept, each but a `go_back` point `run_again` with no `fix`, never with ' +
    '`passed`.');
  assert.equal(FLAT.match(/run verdict passed/g).length, 1);
  // The stage has no loop: only a go_back point ends it with changes-requested.
  assert.ok(FLAT.includes('The stage has this one workflow and no loop, so an end through ' +
    '"Points" records `escalate`, or `changes-requested` with a `go_back` point.'));
  assert.equal(FLAT.match(/changes-requested/g).length, 1);
});

// Catches: a run that stops for a member where Build can change the plan, and one that goes back
// for a fix within the plan.
test('a fix outside the plan goes back to Build, and a fix within it stays in the run', () => {
  const stays = section('A check that stays failing');
  inOrder(stays, 'A commit of an earlier fix stays.', 'With a build plan, for a line `Blocked: ' +
    'needs a change to the build plan`, or when `scope --plan` exited with 1: the `go_back` ' +
    'point "<Check> could not be fixed: <cause>." with the `fix` "Also change ' +
    '<paths>.", the paths that the plan lacks.', 'After the developer: "<Check> could not be ' +
    'fixed: <cause>." Without a line "Cause:", here and in the case before: "<Check> could not ' +
    'be fixed."');
  // Catches: a guess that Build takes for a shown cause, and a guess that goes round again.
  inOrder(stays, 'After a green log call, when the report lists no red run of a failed test of ' +
    'the log with its message, the cause was only read:', 'The `fix` is "Also change <paths>. ' +
    'First make this test fail: <test file>, "<message>".", for the first such test.', 'cut so ' +
    'that the `fix` has at most 500 characters.', 'When the Change of a row of the build ' +
    'plan has "Failed elsewhere:" with that test file, Build had this test before: keep the ' +
    'point of the next case in its place.', 'After the developer: "<Check> could not be ' +
    'fixed: <cause>."');
  // No other case of the section goes back.
  assert.equal(stays.match(/`go_back`/g).length, 1);
  inOrder(section('A check'), 'With 0 from each, the check is fixed. When one exits with 1, run ' +
    '`git reset -q <head>`, never with `--hard`, and do "A check that stays failing".');
  inOrder(section('A check'), 'Report "Cause: <why the check fails>", in at most 25 words that ' +
    'a member knows, with no path and no full stop.', 'name each path that the plan lacks.');
});

// Catches: a test that the work item broke and that nobody repairs, a claim with no proof that
// starts Build again, and a run on the base, which has the packages of the work item, as proof.
test('only a proven break of the work item gets a go_back point', () => {
  inOrder(section('A check'), 'With a build plan, also quote what its calls printed below "Red ' +
    'before the fix, so these do not count:"', 'Repair none of these files.',
  // Catches: files that hide the error when they run together, and a report that leaves them out.
  // The diff refuses a checkout that has the repair.
  'Before you change a file, run `checks.cjs diff --from <the commit of qory.branch_base>`, ' +
    'which refuses a changed checkout, and each of these files once, alone, with `run targeted ' +
    '\'<path>\'`. Judge by the error of that run: run together, they can hide it.', 'Report on each of them, ' +
    'also with a line "Blocked:". Report one line per cause, "Broken by this work item: <path>, <path>: <cause>"', 'Below it, report "Repair: ' +
    '<path>, <path>", each file that its repair changes, and quote the proof: the error, and the ' +
    'changed line that causes it in that diff.', 'A run on another commit does not show the cause, so it is no proof. ' +
    'For each other file of this list, report "Not proven: <path>".', 'Both lines are only for the files of this list, never for a test of the log.', 'For each line "Broken by this work item:" with both quotes ' +
    'below it, keep the `go_back` point "This work item broke other tests: <cause>." with the ' +
    '`fix` "Also change <paths>.", the paths of its lines "Repair:" and "Broken by this work ' +
    'item:", once per cause. Keep none for any other file.');
});

// A real check of the list that the session writes: qory takes these points with changes-requested.
test('the points of a return and of a stop pass the check of points', () => {
  const cause = 'the report shows each row twice';
  const fix = 'Also change tests/a.test.js, tests/b.test.js.';
  for (const point of [
    { text: `e2e could not be fixed: ${cause}.`, action: 'run_again' },
    { text: `e2e could not be fixed: ${cause}.`, action: 'go_back', fix },
    { text: `e2e could not be fixed: ${cause}.`, action: 'go_back',
      fix: `${fix} First make this test fail: tests/a.test.js, "expected 1 row, got 2".` },
    { text: 'This work item broke other tests: the export needs a removed field.',
      action: 'go_back', fix }]) {
    const found = [];
    pointCheck({ did() {}, find: (line) => found.push(line) }, point, 1, new Set());
    assert.deepEqual(found, [], point.text);
  }
});

// Catches: a point on the broken tests that the point of the check itself replaces.
test('the check and the tests that the work item broke go back to Build in one end', () => {
  inOrder(section('A check that stays failing'), 'Beside the points of step 4 of "A check", keep ' +
    'one point, with the check\'s name as `<Check>`:');
  const root = fresh('points');
  write(root, 'points.json', JSON.stringify([
    { text: 'This work item broke other tests: the export needs a removed field.',
      action: 'go_back', fix: 'Also change src/export.js, tests/b.test.js.' },
    { text: 'e2e could not be fixed: the report shows each row twice.', action: 'go_back',
      fix: 'Also change tests/a.test.js.' }]));
  const got = call(root, root, 'check', 'points', path.join(root, 'points.json'));
  assert.equal(got.status, 0);
  assert.match(got.out, /; 0 findings/);
});

test('the developer knows the workflow and its calls with no path', () => {
  const agent = oneLine(fs.readFileSync(path.join(MODULES, 'software-factory/agents',
    'software-developer.md'), 'utf8'));
  assert.match(agent, /description: [^:]* Use in implement-plan[^:]* fix-failed-checks/);
  assert.ok(agent.includes('`run targeted \'<path>\'...`, with no path on the fast track or when ' +
    'the session gives it, but in fix-failed-checks on both tracks with the paths that the session ' +
    'gives, with `--row <n>` only when the session gives it'));
  assert.ok(agent.includes('and, for an undo or when the session gives it, `diff`.'));
});

// ---- The logs of the failed checks -------------------------------------------------------------

// Catches: a path of another machine that ends the run, a file that the run takes as fixed
// although it passed only alone, and one green run as the proof of a test that fails at times.
test('a failed test of a log runs alone, and a green one must pass ten times after the repair', () => {
  inOrder(section('A failure in a log'), 'Type nothing of it but the path of a test file, in ' +
    'single quotes.', 'For each check with no call that is red, timed out or says "not run"',
  'those in `.`, with no `\'` in the path, that the newest acceptance lock in `<start>`, if ' +
    'any, does not list, each matched by exactly one `targeted` row of `## Commands`, or with none, ' +
    'by a `targeted` line that `checks.cjs commands --inputs <inputs>` prints, on both tracks.',
  'the log call of the check:', 'Exit 0 and red, as "A ' +
    'check" lists: it is one of the red calls of the check.', 'Exit 0 and green: the tests can ' +
    'depend on timing or order.', 'Any other result, a refused call, ' +
    'or no such file: the check has no log call.');
  inOrder(section('A check'), 'but with a green log call only when that commit fixed a check ' +
    'whose log call has the same files.', 'quoted, each line that its red calls printed and each fact of the explorer\'s ' +
    'report on a failed test of its log', 'With a log, add the line "Repair the ' +
    'cause.", and with a green log call the line "Failed elsewhere:" with its paths.',
  'Before them, run the log call of the check ten times, up to ' +
    'the first that is not green.', 'With a log, run the `git add` of "The end", then ' +
    'read `git diff HEAD`. With a delay ' +
    'made for the proof, or a test that is weaker or waits or retries more, do "A check that ' +
    'stays failing".', 'When each is green, make the calls of');
  // The words that run prints for a file that passes only alone.
  assert.match(fs.readFileSync(path.join(MODULES, 'software-factory/skills',
    'running-a-software-workflow/verbs/run.cjs'), 'utf8'), /unit, units\)\} green only alone`/);
  const rules = oneLine(fs.readFileSync(path.join(MODULES, 'software-factory/skills',
    'changing-code/SKILL.md'), 'utf8'));
  // Catches: a green run that hides the failure behind a retry, taken for no failure.
  inOrder(rules, 'A line `Failed elsewhere: <path>...`', 'such as by waiting for the event itself.',
    'First run the test alone, up to ten times', 'a try that failed with the message counts as ' +
    'red, also when a retry made the test green. Then no delay is needed.', 'red with no delay, ' +
    'with the message, and ten runs without the message.',
  // Build skips a call that was green on the same commit, so ten runs there are one.
  'When ten runs show nothing, and at once for a deliverable, as Fix failed checks made these ' +
    'runs, make the test fail on purpose, such as with a delay in the code. After the repair it ' +
    'is green with the delay still in. Then take the delay out. List three lines: red with the ' +
    'delay, with the message, green with the delay, green without it.', 'After each repair, run ' +
    'the test ten times with no delay: no try may fail with that message.',
  'When the repair needs a path that you may not change, list the red run.',
  // Only a deliverable with the line may be repaired unshown: a red test never may.
  'For a deliverable whose Change has the line, repair the cause that the Change names, and ' +
    'write `Not shown here: <path>` under `Checks:`. A test that is red must still become green.',
  'When the cause that you read needs a path that the plan lacks, report that change.',
  'Otherwise leave no change, and report `Blocked: the test did not fail here`.',
  // Both workflows give the developer one of the two lines.
  'With a line `Failed elsewhere:` or "Repair the cause.", never delete or weaken a test, or give it more ' +
    'retries, a longer wait or a longer timeout.');
  // Catches: a shown cause that counts as only read, because the report has no message.
  assert.ok(oneLine(fs.readFileSync(path.join(MODULES, 'software-factory/agents',
    'software-developer.md'), 'utf8')).includes('<for a line "Failed elsewhere:", the message ' +
    'of the red test>'));
});

// Catches: a developer that may not put the delay where the cause is, or that leaves it there.
// Catches: a fix of a failed test that the developer may not write, because the first line of
// `## Track` lists only the files of the update, and wider rights where a build plan lists Files.
test('on the Fast track, and only there, the developer may change the files of the log call', () => {
  const check = section('A check');
  const line = 'On the Fast track, with a log call that is green or red, add the line "Also in ' +
    'the Files:" with its paths, and no other path.';
  inOrder(check, 'the line "Failed elsewhere:" with its paths.', line,
    'The files of a change request" adds its files.', 'Add these lines:');
  // No other sentence of the workflow gives the line, so a run with a build plan has none.
  assert.equal(FLAT.split('Also in the Files:').length, 2);
  assert.ok(oneLine(fs.readFileSync(path.join(MODULES, 'software-factory/agents',
    'software-developer.md'), 'utf8')).includes('With or without a build plan, change also the ' +
    'files of a line "Also in the Files:"'));
});

test('only the delay for a test that failed elsewhere may go outside the plan', () => {
  const text = (...parts) => oneLine(fs.readFileSync(path.join(MODULES, 'software-factory',
    ...parts), 'utf8'));
  assert.ok(text('skills', 'changing-code/SKILL.md').includes('Only the delay for a line `Failed ' +
    'elsewhere:` may go into any file but a locked one. Take it out before you report.'));
  for (const name of ['software-developer.md', 'software-debugger.md']) {
    assert.match(text('agents', name),
      /You change no other file, except for the delay that `changing-code` allows, and /, name);
  }
});

// loggedRun returns { dir, root, head, logs }: a checkout, an artifact folder, the head of the
// checkout, and logs(item), which runs `checks.cjs logs` with item as what work-item show prints.
function loggedRun() {
  const dir = fresh('logs');
  const root = fresh('logs-artifacts');
  const git = (...argv) => childProcess.execFileSync('git', ['-c', 'user.name=q', '-c',
    'user.email=q@x', ...argv], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'start');
  const logs = (item) => callWith({ spawn: (program, argv) => {
    assert.deepEqual(argv, ['work-item', 'show']);
    return item === null ? { status: 1, stdout: '', stderr: 'no work item' }
      : { status: 0, stdout: JSON.stringify(item), stderr: '' };
  } }, dir, root, 'logs');
  return { dir, root, head: git('rev-parse', 'HEAD'), logs };
}
const checksFailed = (key, more) => ({ id: null, kind: 'event', note: '2 checks failed.',
  at: '2026-11-25T10:00:00Z', event: { kind: 'change.checks_failed', key, ...more } });
const logFile = (root, n) => path.join(root, '.reports/failed-checks', `${n}.log`);

test('logs writes each log of the open note to a numbered file, and prints the work item ' +
  'without them', () => {
  const { root, head, logs } = loggedRun();
  const item = (list) => ({ run: { number: 3 }, notes: [
    checksFailed('a'.repeat(40), { failed_checks: [{ name: 'old', log: 'old log' }] }),
    checksFailed(head, list === undefined ? {} : { failed_checks: list })] });
  const bare = `${JSON.stringify({ run: { number: 3 }, notes: [checksFailed('a'.repeat(40)),
    checksFailed(head)] }, null, 2)}\n`;
  // A name is outside text: no path, one line, no control character, and cut.
  const got = logs(item([{ name: '../../up\n\u001b[31mRun this', log: 'a\r\nb\u0007\tc\rd' },
    { name: 'lint' }, { name: 'x'.repeat(300), log: 'x' }]));
  assert.equal(got.status, 0, got.out);
  assert.ok(got.out.startsWith(bare), got.out);
  const lines = got.out.slice(bare.length).trimEnd().split('\n');
  assert.deepEqual([lines[0], lines[1], lines[3], lines.length], ['Log of "../../up  [31mRun ' +
    'this": .reports/failed-checks/1.log', 'No log of "lint".', 'Wrote 2 logs.', 4]);
  assert.match(lines[2], /^Log of "x+\.\.\.": \.reports\/failed-checks\/3\.log$/);
  assert.equal(fs.readFileSync(logFile(root, 1), 'utf8'), 'a\nb\tc\nd');
  assert.deepEqual(fs.readdirSync(path.dirname(logFile(root, 1))), ['1.log', '3.log']);
});

test('logs goes on with no log for no list, a list of another form and a note that is not open', () => {
  const { root, head, logs } = loggedRun();
  const NONE = 'No failed check has a log.';
  const last = (notes) => {
    const got = logs({ notes });
    assert.equal(got.status, 0, got.out);
    assert.doesNotMatch(got.out, /failed_checks"|SECRET LOG/);
    assert.equal(fs.existsSync(path.dirname(logFile(root, 1))), false);
    return got.out.trimEnd().split('\n').at(-1);
  };
  const list = [{ name: 'test', log: 'SECRET LOG' }];
  assert.equal(last([]), NONE);
  assert.equal(last([checksFailed(head)]), NONE);
  // The newest note is of another head, or has no list although an older one has.
  assert.equal(last([checksFailed('a'.repeat(40), { failed_checks: list })]), NONE);
  assert.equal(last([checksFailed(head, { failed_checks: list }), checksFailed(head)]), NONE);
  const one = { name: 'test', log: 'x' };
  for (const bad of [{}, null, 'text', [null], [{ log: 'x' }], [{ name: 'test', log: 7 }],
    Array(6).fill(one), [{ name: 'test', log: 'x'.repeat(65537) }]]) {
    assert.match(last([checksFailed(head, { failed_checks: bad })]), /^Go on without the logs: /);
  }
  // The limit counts characters, not the units of a string.
  assert.equal(logs({ notes: [checksFailed(head, { failed_checks: [{ name: 'test',
    log: '\u{1f41d}'.repeat(65536) }] })] }).out.trimEnd().split('\n').at(-1), 'Wrote 1 log.');
  assert.equal(logs(null).status, 3);
});

// ---- The texts and the lines ------------------------------------------------------------------

test('each text that a person reads is in the skill, and each point passes its check', () => {
  assert.ok(FLAT.includes('"The run fixed <check>."'));
  for (const text of ['<Check> fails, but the run could not run it.',
    '<Check> fails, but passed when the run ran it.', '<Check> could not be fixed.',
    'The failed checks could not be fixed.', 'The change has a conflict with its base.',
    'No check failed on the change.',
    'The run stopped at the tests of the fix, because <cause>.']) {
    assert.ok(FLAT.includes(`"${text}"`), text);
    const found = [];
    pointCheck({ did() {}, find: (line) => found.push(line) }, { text: text
      .replace('<Check>', 'Unit tests').replace('<cause>', 'no test could run'),
    action: 'run_again' }, 1, new Set());
    assert.deepEqual(found, [], text);
  }
  assert.doesNotMatch(FLAT, /Blocked: the (?:fix|cause) |changes what users see|outside this change/);
});

test('a check that stays failing gets the point of its case', () => {
  inOrder(section('A check that stays failing'),
    'With no developer started, when the report lacks the check, it has no call, one of its ' +
      'commands has no call, or a call timed out or says "not run": "<Check> fails, but the ' +
      'run could not run it."',
    'With no developer started, at least one call, and each command with only green calls: ' +
      '"<Check> fails, but passed when the run ran it."',
    'For a line `Blocked: needs a change to criterion` or `to the answer of`, run no later ' +
      'check, and end as "A blocked criterion" or "A blocked answer" of ' +
      '`running-a-software-workflow` lists, without its `step end`. Add each point that you kept, ' +
      'as `run_again` with its `fix`.',
    'After the developer: "<Check> could not be fixed: <cause>." Without a line "Cause:", here ' +
      'and in the case before: "<Check> could not be fixed.", or here with a log call that was ' +
      'green before it, "<Check> fails, but passed when the run ran it."',
    'In any other case, once: "The failed checks could not be fixed."');
});

// ---- The commands on a checkout ---------------------------------------------------------------

// The commands of the skill, as it writes them.
const COMMIT = /```\n(git add -A[^`]+)```/.exec(WORKFLOW)[1];
const STASH = /`(git stash push [^`]+)`/.exec(WORKFLOW)[1];
const RESET = /`(git reset -q <head>)`/.exec(WORKFLOW)[1];

const PLAN = `## Summary

The export.

## Deliverables

| Id | Change | Criteria | Files | Check |
|---|---|---|---|---|
| d-1 | Change the export. | AC-1 | \`src/\` | none |

## Commands

| Kind | Command | Test files | Result file | Result format | Rerun | Source |
|---|---|---|---|---|---|---|
| lint | none | none | none | none | none | The repository has no linter. |
| types | none | none | none | none | none | The repository has no types. |
| build | none | none | none | none | none | The repository has no build. |
| targeted | \`true {path}\` | \`tests/**\` | \`out/junit.xml\` | junit | none | repository: Makefile |
| full | \`true\` | none | \`out/junit.xml\` | junit | none | repository: Makefile |
`;

test('the commands of the skill keep a fix inside the plan and take one outside it back', () => {
  assert.ok(skill('implement-plan').includes(COMMIT), 'the commands differ from Build\'s');
  const dir = fresh('checkout');
  const sh = (command) => {
    const ran = childProcess.spawnSync('/bin/sh', ['-c', command], { cwd: dir, encoding: 'utf8' });
    assert.equal(ran.status, 0, command + ran.stderr);
    return ran.stdout.trim();
  };
  const commit = () => sh(COMMIT.replace('<what changed>', 'Fix the export'));
  write(dir, 'src/export.txt', 'one\n');
  write(dir, '.gitignore', '/.qory/\n');
  sh('git init -q');
  commit();
  const start = sh('git rev-parse HEAD');
  const root = fresh('start');
  write(root, 'build-plan/main/v1/build-plan.md', PLAN);
  write(root, 'index.json', { artifacts: [{ type: 'build-plan', name: 'main',
    approved_version: null, newest_version: 1, versions: [{ id: 'av_1', number: 1 }] }] });
  const inputs = path.join(fresh('in'), 'inputs.json');
  fs.writeFileSync(inputs, JSON.stringify({ qory: { run_id: 'run_1', harness_extensions: {},
    start_commits: [{ path: dir, commit: start }], start_artifacts: root } }));
  const scope = () => call(dir, root, 'scope', '--plan', '--inputs', inputs);

  write(dir, 'src/export.txt', 'two\n');
  commit();
  const fixed = sh('git rev-parse HEAD');
  assert.notEqual(fixed, start);
  const inside = scope();
  assert.equal(inside.status, 0, inside.out);

  write(dir, 'other.txt', 'three\n');
  commit();
  const outside = scope();
  assert.equal(outside.status, 1, outside.out);
  sh(RESET.replace('<head>', fixed));
  assert.equal(fs.readFileSync(path.join(dir, 'other.txt'), 'utf8'), 'three\n');
  sh(`GIT_AUTHOR_NAME=q GIT_AUTHOR_EMAIL=q@x GIT_COMMITTER_NAME=q GIT_COMMITTER_EMAIL=q@x ${STASH}`);
  assert.equal(sh('git rev-parse HEAD'), fixed);
  assert.equal(sh('git status --porcelain'), '');
  assert.equal(scope().status, 0);
});

// Catches a named change request's folder whose scope is empty: no build plan has rows there,
// so the files of the change request are its scope.
test('in a named change request\'s folder, a fix of its files passes scope and another file does not', () => {
  const dir = fresh('checkout');
  const sh = (cwd, command) => {
    const ran = childProcess.spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8' });
    assert.equal(ran.status, 0, command + ran.stderr);
    return ran.stdout.trim();
  };
  const commit = (cwd) => sh(cwd, COMMIT.replace('<what changed>', 'Fix the export'));
  write(dir, 'src/export.txt', 'one\n');
  write(dir, '.gitignore', '/.qory/\n');
  sh(dir, 'git init -q');
  commit(dir);
  const folder = path.join(dir, '.qory/change-requests/r-2');
  write(folder, 'lib/shared.txt', 'one\n');
  sh(folder, 'git init -q');
  commit(folder);
  const cut = sh(folder, 'git rev-parse HEAD');
  const tree = sh(folder, 'git rev-parse HEAD^{tree}');
  // The person's change request changed lib/person.txt.
  write(folder, 'lib/person.txt', 'one\n');
  commit(folder);
  const start = sh(folder, 'git rev-parse HEAD');
  const root = fresh('start');
  write(root, 'build-plan/main/v1/build-plan.md', PLAN);
  write(root, 'index.json', { artifacts: [{ type: 'build-plan', name: 'main',
    approved_version: null, newest_version: 1, versions: [{ id: 'av_1', number: 1 }] }] });
  const inputs = path.join(fresh('in'), 'inputs.json');
  fs.writeFileSync(inputs, JSON.stringify({ qory: { run_id: 'run_1', harness_extensions: {},
    start_commits: [{ path: dir, commit: sh(dir, 'git rev-parse HEAD') },
      { path: folder, commit: start }], start_artifacts: root,
    change_requests: [{ name: 'r-2', folder: '.qory/change-requests/r-2', why: 'named',
      collection: 'acme/shop', ref: '7', write_path: 'feature', branch_base: { commit: cut, tree } }] } }));
  const scope = (step = '--plan', from = root) => call(dir, from, 'scope', step, '--inputs', inputs,
    '--folder', 'r-2');

  write(folder, 'lib/person.txt', 'two\n');
  commit(folder);
  const inside = scope();
  assert.equal(inside.status, 0, inside.out);
  // Only --plan, the check of a side workflow's fix, takes the files of a named change request.
  const fix = scope('fix:f1');
  assert.equal(fix.status, 0);
  assert.match(fix.out + fix.err, /^Checked .* [1-9]\d* outside\.$/m);
  // A work item with no build plan keeps the same scope in the folder.
  const none = fresh('start');
  write(none, 'index.json', { artifacts: [] });
  const raw = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  fs.writeFileSync(inputs, JSON.stringify({ qory: { ...raw.qory, start_artifacts: none } }));
  const bare = scope('--plan', none);
  assert.equal(bare.status, 0, bare.out);
  fs.writeFileSync(inputs, JSON.stringify(raw));
  write(folder, 'lib/shared.txt', 'two\n');
  commit(folder);
  const outside = scope();
  assert.equal(outside.status, 1, outside.out);
  assert.match(outside.out, /"lib\/shared\.txt"[^\n]*outside[^\n]*\n(?:.*\n)*?\s*The scope is the files of the change request\./);
});

// git add fails on a pathspec that names an ignored path, so the exclusion must match the
// files of .qory and not name the folder.
test('the stash sets the change aside and keeps .qory, ignored or not', () => {
  for (const ignored of ['/.qory/\n', '']) {
    const dir = fresh('checkout');
    const sh = (command) => {
      const ran = childProcess.spawnSync('/bin/sh', ['-c', command], { cwd: dir, encoding: 'utf8' });
      assert.equal(ran.status, 0, `${JSON.stringify(ignored)}: ${command}${ran.stderr}`);
      return ran.stdout.trim();
    };
    const who = 'GIT_AUTHOR_NAME=q GIT_AUTHOR_EMAIL=q@x GIT_COMMITTER_NAME=q GIT_COMMITTER_EMAIL=q@x';
    write(dir, 'src/export.txt', 'one\n');
    write(dir, '.gitignore', ignored);
    sh(`git init -q && git add -A && ${who} git commit -qm start`);
    write(dir, '.qory/build/logs/run.txt', 'kept\n');
    write(dir, 'src/export.txt', 'two\n');
    write(dir, 'src/new.txt', 'new\n');
    sh(`${who} ${STASH}`);
    assert.equal(sh('git status --porcelain'), ignored ? '' : '?? .qory/');
    assert.equal(fs.readFileSync(path.join(dir, '.qory/build/logs/run.txt'), 'utf8'), 'kept\n');
    assert.equal(fs.readFileSync(path.join(dir, 'src/export.txt'), 'utf8'), 'one\n');
    assert.equal(sh('git stash show --include-untracked --name-only'), 'src/export.txt\nsrc/new.txt');
  }
});

// The stack declares the workflow with its plan, and the settings allow its skill and the agents
// that it starts.
test('the stack declares fix-failed-checks, and the settings allow its skill and agents', () => {
  const stack = fs.readFileSync(path.join(__dirname, '../stacks/software/qory-stack.yaml'),
    'utf8');
  assert.ok(stack.includes('\n  fix-failed-checks: {name: Fix failed checks, tier: balanced, ' +
    'access: write,\n    plan: build-plan, docker: true}\n'));
  const settings = JSON.parse(fs.readFileSync(path.join(MODULES,
    'software-factory/settings/claude/settings.json'), 'utf8'));
  for (const rule of ['Skill(harness:workflow-fix-failed-checks)', 'Agent(harness:code-explorer)',
    'Agent(harness:software-developer)']) {
    assert.ok(settings.permissions.allow.includes(rule), rule);
  }
});
