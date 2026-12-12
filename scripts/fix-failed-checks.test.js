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
  // A later start of Fix failed checks reads the notes of the earlier ones too: only the last
  // note of each change request names the checks of the newest commit.
  inOrder(order, 'Of the entries of `notes` whose `kind` is `event` and whose `event.kind` is ' +
    '`change.checks_failed`, take the last one of each `event.change_ref`, and the last one ' +
    'with none', 'With no line of the folder `.`, start no agent', 'start the explorer',
  'which command of the repository runs it?', 'For each check that the lines of the folder `.` ' +
    'name, find the row of `## Commands`', 'A check with no call, or that the report does not ' +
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

test('the event states the change of a failed check, and a check of another folder runs nothing', () => {
  const text = section('The folder of the change');
  inOrder(text, 'An event note states its change request in `event.change_ref`, an object ' +
    'with `collection` and `ref`.', 'the `folder` of the entry of `qory.change_requests` of ' +
    'the input file with the same `collection` and `ref`. With no `change_ref`, or no such ' +
    'entry, that folder is `.`, the working folder.', 'a check of another folder cannot run here.');
  inOrder(section('The order of the run'), 'A check that a line of another folder than `.` ' +
    'names cannot run here: leave it failing. With no line of the folder `.`, start no agent',
  'each line of the folder `.`, quoted');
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
  'With no point, write "The failing checks could not be fixed."');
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
    assert.ok(agent.includes('`run targeted --inputs <path>`, with no path, on the fast track ' +
      'or when the session gives you that call'), name);
  }
});

// ---- The texts and the lines ------------------------------------------------------------------

test('each text that a person reads is in the skill, and each point passes its check', () => {
  assert.ok(FLAT.includes('"The run fixed <check>."'));
  const rules = pointRules(registry.loadRegistry(path.join(MODULES, 'core')));
  for (const text of ['<Check> fails, and the fix changes what users see: <what>.',
    '<Check> fails for a cause outside this change: <cause>.',
    '<Check> fails, and the fix is outside the plan: <cause>.',
    '<Check> fails, but could not run here.', '<Check> fails, but passes here.',
    '<Check> could not be fixed.',
    'The failing checks could not be fixed.']) {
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
      write(root, 'points.json', [{ text: 'The failing checks could not be fixed.',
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
    'It could not run here: "<Check> fails, but could not run here."',
    'The check passed in step 5 of "The order of the run": "<Check> fails, but passes here."',
    '`Blocked: the cause is outside the change: <cause>`: "<Check> fails for a cause outside ' +
      'this change: <cause>."',
    '`Blocked: needs a change to the build plan: <cause>`: "<Check> fails, and the fix is ' +
      'outside the plan: <cause>."',
    'The last attempt was red, or a `lock --verify` was: "<Check> could not be fixed."',
    'In any other case: "The failing checks could not be fixed." Write this point once.');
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
