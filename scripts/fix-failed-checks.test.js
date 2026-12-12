// Tests of the workflow fix-failed-checks: what its skill makes the session do, the texts of its
// points, the "Blocked:" lines that it gives the developer and the debugger, and its git
// commands around the verb scope on a checkout.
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
const { pointCheck, pointRules } = require(path.join(CORE, 'types/points.cjs'));
const registry = require(path.join(CORE, 'lib/registry.cjs'));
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
function call(cwd, root, ...argv) {
  let out = '';
  let err = '';
  const first = watch();
  const status = main(argv, {
    out: { write: (chunk) => { out += chunk; } },
    err: { write: (chunk) => { err += chunk; } },
    cwd, artifacts: [root], plugin, firstLine: first.firstLine,
  });
  first.check(status, err);
  return { status, out: out + err };
}

// ---- What the session does --------------------------------------------------------------------

test('the skill loads the shared skills and starts the explorer, the developer and the debugger', () => {
  assert.match(WORKFLOW, /\nname: workflow-fix-failed-checks\ndescription: "/);
  assert.match(WORKFLOW, /\nThis workflow requires subagents\.\n/);
  assert.deepEqual([...new Set(WORKFLOW.match(/\$\{qory:[^}]+\}/g))].sort(), [
    '${qory:agents/debugger}', '${qory:agents/developer}', '${qory:agents/explorer}',
    '${qory:skills/run-artifacts}', '${qory:skills/running-a-software-workflow}',
    '${qory:skills/running-a-workflow}']);
});

test('the failed checks come from the event notes, and their commands from the repository', () => {
  const order = section('The order of the run');
  inOrder(order, 'Take the open note, as "The open note" lists.',
    'With none, start no agent', 'start the explorer', 'the line of the open note, quoted',
  'which command of the repository runs it?', 'For each check that the line of the open note ' +
    'names, find the row of `## Commands`', 'A check with no call, or that the report does not ' +
    'have, cannot run here: leave it failing.', 'Type no command of the report.',
  'Run each call once', 'before any fix. With 0, the check passes here, so nothing here shows ' +
    'its cause: leave it failing.', 'A check whose call stopped at its time limit cannot run here: leave it ' +
    'failing too.', 'Do "A check" for each other check whose call exits with 1',
  'Do "A check that stays failing" for each check that these steps leave failing, then do ' +
    '"The end".');
  assert.ok(section('What stays as it is').includes('The run knows a failed check only from ' +
    'its event note and the repository: read it nowhere else.'));
});

test('the rules name no forge, vendor, language or tool that runs checks', () => {
  assert.doesNotMatch(FLAT, /\b(github|gitlab|bitbucket|gitea|jenkins|circleci|buildkite|travis|actions|CI|gh|pull requests?|npm|pnpm|yarn|node|python|go test|ruby|java|typescript|javascript|rust|eslint|vitest|jest|aws)\b/i);
});

// No note names its change request yet, so the open note is of the working folder.
test('the open note is of the working folder', () => {
  assert.ok(section('The folder of the change').includes('No note names its change request ' +
    'yet, so each failed check is of `.`, the working folder'));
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
  inOrder(open, 'The run takes one note of `work-item show`: the newest whose `kind` is ' +
    '`event` and whose `event.kind` is `change.checks_failed`: an older note is of checks that ' +
    'ran before it.', 'Its `event.key` is the version of the change that the checks failed on: ' +
    'the head commit of the change.', 'The note is open when its `event.key` is the commit ' +
    'that `git rev-parse HEAD` prints in `.` in step 1, before any agent starts',
  'With another key, or none, the change has moved on since, and a new head gets its own ' +
    'checks, so the note is not open.');
  assert.doesNotMatch(open, /`at`|last `passed`|artifact pull verdict/);
  const order = section('The order of the run');
  assert.doesNotMatch(order, /every open note|each open note|oldest first|open notes/);
  inOrder(order, 'Take the open note', 'and the line of the open note, quoted');

  // openNote follows the section: the newest checks_failed note of notes, oldest first as
  // work-item show prints them, when its event.key is the head that the command prints in dir.
  const command = /`(git rev-parse HEAD)` prints in `\.`/.exec(FLAT)[1];
  const dir = fresh('head');
  const who = 'GIT_AUTHOR_NAME=q GIT_AUTHOR_EMAIL=q@x GIT_COMMITTER_NAME=q GIT_COMMITTER_EMAIL=q@x';
  const sh = (line) => childProcess.spawnSync('/bin/sh', ['-c', `${who} ${line}`],
    { cwd: dir, encoding: 'utf8' }).stdout.trim();
  const openNote = (notes) => {
    const newest = notes.filter((one) => one.kind === 'event' &&
      one.event.kind === 'change.checks_failed').at(-1);
    return newest && newest.event.key === sh(command) ? newest : null;
  };
  const note = (key, text, at) => ({ id: null, kind: 'event', note: text, at,
    event: { kind: 'change.checks_failed', ...(key ? { key } : {}) } });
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
  assert.equal(openNote([note(undefined, 'Checks failed: lint.', live.at)]), null);
  // A note that arrives during a session on the same head stays open for the next session, as
  // Qory Apiary keeps it, whatever its time: the next session takes it.
  const later = note(sh('git rev-parse HEAD'), 'Checks failed: build.', '2026-11-25T11:00:00Z');
  assert.equal(openNote([older, live, later]), later);
  assert.notEqual(first, later.event.key);
});

// A merge of the base in progress is no failed check to fix: it ends at once with a point.
// With no open note, nothing failed, and the run ends with a point too, never with passed.
test('a merge in progress and a run with no open note start no agent and end with a point', () => {
  inOrder(section('The order of the run'), 'When `git rev-parse -q --verify MERGE_HEAD` prints ' +
    'a commit, a merge of the base is in progress: start no agent, and end as "Points" of ' +
    '`running-a-workflow` lists, with the one point "The change has a conflict with its base."',
  'Take the open note', 'With none, start no agent, and end as "Points" lists, with the one ' +
    'point "No check failed on the change."', 'start the explorer');
  // The command prints a commit only while a merge is in progress.
  const command = /`(git rev-parse -q --verify MERGE_HEAD)`/.exec(WORKFLOW)[1];
  const dir = fresh('merge');
  const who = 'GIT_AUTHOR_NAME=q GIT_AUTHOR_EMAIL=q@x GIT_COMMITTER_NAME=q GIT_COMMITTER_EMAIL=q@x';
  const sh = (line) => childProcess.spawnSync('/bin/sh', ['-c', `${who} ${line}`],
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

test('the Fast track runs its full suite, and a check with no plan cannot run', () => {
  const order = section('The order of the run');
  assert.ok(order.includes('`run targeted --inputs <inputs>`, with no path, for a `targeted` ' +
    'row or the row `full`.'));
  assert.doesNotMatch(order, /The Fast track has only/);
  assert.ok(order.includes('no check can run here: start no agent, leave each check failing'));
});

test('the fix stays inside the plan, and the criteria and the locked checks stay', () => {
  const stays = section('What stays as it is');
  assert.ok(stays.includes('The fix stays inside the approved plan: the Files cells of the ' +
    'build plan, or on the Fast track the kind of the proposal. `scope --plan` checks it.'));
  assert.ok(stays.includes('The acceptance criteria and the locked checks stay as they are. No ' +
    'fix removes, skips or weakens a check.'));
  const check = section('A check');
  assert.ok(check.includes('The acceptance criteria and the locked checks stay as they are.'));
  // The fast track proves commits alone, so the commit comes before scope on both tracks.
  inOrder(check, 'Keep `<head>`', 'Do at most 3 attempts. The first and the second start the ' +
    'developer, and the third starts the debugger. On the Fast track, do only the first two.',
  'Check its report', 'Run the call of the check, of each check that passed in step 5 of "The ' +
    'order of the run", and of each check that a commit of this session fixed, each call once. ' +
    'When one exits with 1, the attempt is red.',
  'commit with the two commands of "The end"', 'With no change to commit, the attempt is red.',
  'scope --plan --inputs <inputs>', 'off the Fast track, `<skill folder>/checks.cjs lock ' +
    '--verify`', '`git reset -q <head>`, never with `--hard`');
  // scope takes the id of no step here, and no build ledger is written.
  assert.doesNotMatch(FLAT, /scope (?:fix|deliverable):|step begin|checks\.cjs freeze/);
  assert.ok(FLAT.includes('This workflow runs no step of "The build ledger".'));
});

test('the session passes only with a fix and no check left failing', () => {
  const end = section('The end');
  inOrder(end, 'When this session made a commit and left no check failing, run `<qory> run ' +
    'verdict passed` as the last command', 'Otherwise never record `passed`', 'with ' +
    '`escalate` and the points of the checks left failing, each as `run_again` with no `fix`.',
  'With no point, write "The failed checks could not be fixed."');
  assert.equal(FLAT.match(/run verdict passed/g).length, 1);
  // The stage has no loop: changes-requested would pass it with the checks still failing.
  assert.ok(FLAT.includes('The stage of Fix failed checks has this one workflow and no loop, ' +
    'so an end through "Points" records `escalate`.'));
  assert.doesNotMatch(FLAT, /does not go round/);
  assert.doesNotMatch(FLAT, /changes-requested/);
});

test('the developer and the debugger know the workflow and its call with no path', () => {
  for (const name of ['software-developer', 'software-debugger']) {
    const agent = oneLine(fs.readFileSync(path.join(MODULES, 'software-factory/agents',
      `${name}.md`), 'utf8'));
    assert.match(agent, /description: [^:]* Use in implement-plan[^:]* in fix-failed-checks, for the /);
    assert.ok(agent.includes('`run targeted --inputs <path>`, with no path, only when the ' +
      'session gives you that call'), name);
    assert.doesNotMatch(agent, /with no path, on the fast track/, name);
  }
});

// ---- The texts and the lines ------------------------------------------------------------------

test('each text that a person reads is in the skill, and each point passes its check', () => {
  assert.ok(FLAT.includes('"The run fixed <check>."'));
  const rules = pointRules(registry.loadRegistry(path.join(MODULES, 'core')));
  for (const text of ['<Check> fails, and the fix changes what users see: <what>.',
    '<Check> fails for a cause outside this change: <cause>.',
    '<Check> fails, and the fix is outside the plan: <cause>.',
    '<Check> fails, but the run could not run it.',
    '<Check> fails, but passed when the run ran it.', '<Check> could not be fixed.',
    'The failed checks could not be fixed.', 'The change has a conflict with its base.',
    'No check failed on the change.']) {
    assert.ok(FLAT.includes(`"${text}"`), text);
    const found = [];
    pointCheck({ did() {}, find: (line) => found.push(line) }, { text: text
      .replace('<Check>', 'Unit tests').replace('<what>', 'the list shows 20 orders, not 10')
      .replace('<cause>', 'the package server does not respond'), action: 'run_again' }, 1,
    new Set(), new Set(), rules);
    assert.deepEqual(found, [], text);
  }
});

test('the Blocked: lines of the skill pass the report check and need no question', () => {
  const lines = FLAT.match(/"Blocked: [^"]+: <(?:what|cause)>"/g).map((one) => one.slice(1, -1));
  assert.equal(lines.length, 2);
  for (const agent of ['software-developer', 'software-debugger']) {
    for (const line of lines) {
      const root = fresh('run');
      write(root, 'index.json', { artifacts: [] });
      write(root, `.reports/${agent}-1.md`, `${line.replace(/<\w+>/, 'the list is shorter')}\n` +
        'blocked\n');
      const report = path.join(root, `.reports/${agent}-1.md`);
      const reported = call(tmp, root, 'report', agent, report, '--returned', 'blocked', '0');
      assert.equal(reported.status, 0, reported.out);
      write(root, 'points.json', [{ text: 'The failed checks could not be fixed.',
        action: 'run_again' }]);
      const points = path.join(root, 'points.json');
      const checked = call(tmp, root, 'check', 'points', points);
      assert.equal(checked.status, 0, checked.out);
      // A line on a criterion needs a question, so the skill sends it to its section.
      write(root, `.reports/${agent}-1.md`, 'Blocked: needs a change to criterion ac-1: none\n' +
        'blocked\n');
      assert.equal(call(tmp, root, 'check', 'points', points).status, 1);
    }
  }
  assert.ok(section('A check that stays failing').includes('end as "A blocked criterion" or ' +
    '"A blocked answer" of `running-a-software-workflow` lists'));
});

test('a check that stays failing gets the point of its case', () => {
  inOrder(section('A check that stays failing'),
    'It could not run here: "<Check> fails, but the run could not run it."',
    'The check passed in step 5 of "The order of the run": "<Check> fails, but passed when ' +
      'the run ran it."',
    '`Blocked: the cause is outside the change: <cause>`: "<Check> fails for a cause outside ' +
      'this change: <cause>."',
    '`Blocked: needs a change to the build plan: <cause>`: "<Check> fails, and the fix is ' +
      'outside the plan: <cause>."',
    'The last attempt was red, or a `lock --verify` was: "<Check> could not be fixed."',
    'In any other case: "The failed checks could not be fixed." Write this point once.');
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

| Kind | Command | Test files | Result file | Result format | Source |
|---|---|---|---|---|---|
| lint | none | none | none | none | The repository has no linter. |
| types | none | none | none | none | The repository has no types. |
| build | none | none | none | none | The repository has no build. |
| targeted | \`true {path}\` | \`tests/**\` | \`out/junit.xml\` | junit | repository: Makefile |
| full | \`true\` | none | \`out/junit.xml\` | junit | repository: Makefile |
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
    'access: write,\n    plan: build-plan}\n'));
  const settings = JSON.parse(fs.readFileSync(path.join(MODULES,
    'software-factory/settings/claude/settings.json'), 'utf8'));
  for (const rule of ['Skill(harness:workflow-fix-failed-checks)', 'Agent(harness:code-explorer)',
    'Agent(harness:software-developer)', 'Agent(harness:software-debugger)']) {
    assert.ok(settings.permissions.allow.includes(rule), rule);
  }
});
