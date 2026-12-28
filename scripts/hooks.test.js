// Tests of the workflow hooks at a point inside a session: the verb hooks of the checks script
// of running-a-workflow, which runs the hooks of one point and records them. scripts/check.sh
// runs them.
'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const composed = require('./composed-home.js');

const SKILL = path.join(__dirname, '../modules/core/skills/running-a-workflow');
const { main } = require(path.join(SKILL, 'checks.cjs'));

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// The hooks.json that qory writes for a checkout with a check hook at each point inside a
// session of the software stack: scripts/demo-scripts.test.js composes such a checkout.
const HOOKS = [
  { workflow: 'plan-implementation', at: 'after-code-map', point_at: 'inside', kind: 'check',
    name: 'map.sh', run: ['scripts/map.sh'], required: true, timeout_seconds: 600, index: 0 },
  { workflow: 'implement-plan', at: 'after-deliverable', point_at: 'inside', kind: 'check',
    name: 'lint.sh', run: ['scripts/lint.sh', 'all'], required: true, timeout_seconds: 600,
    index: 1 },
  { workflow: 'plan-implementation', at: 'after-plan', point_at: 'end', kind: 'check',
    name: 'plan.sh', run: ['scripts/plan.sh'], required: true, timeout_seconds: 600, index: 2 },
];

// PROGRAMS are the hooks' programs that session commits, by path.
const PROGRAMS = {
  'scripts/map.sh': '#!/bin/sh\necho "mapped $HOME ${QORY_SESSION:-none}" > map.txt\n',
  'scripts/lint.sh': '#!/bin/sh\necho "lint $1: 2 problems"\nexit 1\n',
};

// session returns a session in a run: a working folder whose commit has programs, the files
// of PROGRAMS with those given, an artifact folder in it, and a composed home with hooks in its
// hooks.json and that commit as qory.branch_base.commit of its inputs.json, with the members qory.
let sessions = 0;
function session(programs = {}, hooks = HOOKS, qory = {}) {
  const dir = path.join(tmp, `session-${++sessions}`);
  const cwd = path.join(dir, 'work');
  fs.mkdirSync(path.join(cwd, 'scripts'), { recursive: true });
  for (const [file, text] of Object.entries({ ...PROGRAMS, ...programs })) {
    fs.writeFileSync(path.join(cwd, file), text, { mode: 0o755 });
  }
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Sample',
    '-c', 'user.email=sample@example.com', ...args], { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('add', 'scripts');
  git('commit', '-q', '-m', 'Add the hooks');
  const plugin = composed.runHome(path.join(dir, 'home'),
    { branch_base: { commit: git('rev-parse', 'HEAD') }, ...qory });
  fs.writeFileSync(path.join(dir, 'home', 'hooks.json'), JSON.stringify({ hooks }));
  const root = path.join(cwd, '.qory', 'artifacts');
  fs.mkdirSync(root, { recursive: true });
  return { plugin, cwd, root };
}

// call runs checks.cjs with argv in s, as session 2 of the run, and returns its status and output.
// env replaces the environment of the session.
function call(s, argv, env = { ...process.env, QORY_SESSION: '2' }) {
  let out = '';
  let err = '';
  const status = main(argv, { plugin: s.plugin, cwd: s.cwd, artifacts: [s.root],
    env,
    out: { write: (text) => { out += text; } }, err: { write: (text) => { err += text; } } });
  return { status, out, err };
}

const records = (s) => JSON.parse(fs.readFileSync(path.join(s.root, '.reports', 'hooks-2.json'),
  'utf8'));

test('hooks runs the hook at each point inside a session and records it', () => {
  const s = session();
  const mapped = call(s, ['hooks', 'after-code-map']);
  assert.equal(mapped.status, 0, mapped.err);
  // The hook gets HOME=/tmp and none of the session's variables, as qory starts a hook.
  assert.equal(fs.readFileSync(path.join(s.cwd, 'map.txt'), 'utf8'), 'mapped /tmp none\n');
  assert.match(mapped.out, /^Ran 1 hook at after-code-map: 0 required red\. The records are in /);
  assert.deepEqual(records(s), { session: 2, hooks: [{ name: 'map.sh', index: 0,
    at: 'after-code-map', kind: 'check', required: true, verdict: 'green', exit_code: 0,
    reviewer: 'hook-0', findings: [] }] });

  // qory adds --inputs to each verb that it runs for a session on the computer of a member.
  const linted = call(s, ['hooks', 'after-deliverable', '--inputs', 'inputs.json']);
  assert.equal(linted.status, 1);
  assert.match(linted.err, /^lint all: 2 problems$/m);
  assert.match(linted.out, /^Change the work so that the hook lint\.sh passes\.\n  it exited with status 1\n/);
  assert.deepEqual(records(s).hooks[1], { name: 'lint.sh', index: 1, at: 'after-deliverable',
    kind: 'check', required: true, verdict: 'red', cause: 'it exited with status 1',
    exit_code: 1, reviewer: 'hook-1', findings: [{ id: 'f1', severity: 'blocking',
      quote: 'scripts/lint.sh all', problem: 'it exited with status 1',
      fix: 'Change the work so that the hook lint.sh passes.',
      proof: 'failing check: hook lint.sh exited 1',
      point: 'The hook lint.sh failed: it exited with status 1.' }] });
  assert.equal(records(s).hooks.length, 2);
});

test('hooks counts the session by qory.session of inputs.json when no variable gives it', () => {
  const s = session({}, HOOKS, { session: 2 });
  const env = { ...process.env };
  delete env.QORY_SESSION;
  assert.equal(call(s, ['hooks', 'after-code-map'], env).status, 0);
  assert.equal(records(s).session, 2);
});

test('hooks runs the program of the pinned commit, with PATH of the session', () => {
  const s = session({ 'scripts/hello.js': '#!/usr/bin/env node\n' +
    "require('node:fs').writeFileSync('hello.txt', `hello from ${process.env.HOME}\\n`);\n" },
  [{ ...HOOKS[0], name: 'hello.js', run: ['scripts/hello.js'] }]);
  // An edit in the working folder does not change the program that runs.
  fs.writeFileSync(path.join(s.cwd, 'scripts', 'hello.js'), '#!/bin/sh\nexit 0\n');
  assert.equal(call(s, ['hooks', 'after-code-map']).status, 0);
  assert.equal(fs.readFileSync(path.join(s.cwd, 'hello.txt'), 'utf8'), 'hello from /tmp\n');
});

test('hooks at a point with no hook inside the session runs and records nothing', () => {
  const s = session();
  // hooks.json lists a hook at after-plan, at the end of the session, which qory runs.
  const none = call(s, ['hooks', 'after-plan']);
  assert.equal(none.status, 0);
  assert.equal(none.out, 'Ran no hook: hooks.json lists none inside the session at after-plan.\n');
  assert.equal(fs.existsSync(path.join(s.root, '.reports')), false);
});

test('hooks records a hook that ran past its limit as qory does, with no exit status', () => {
  const s = session({ 'scripts/map.sh': '#!/bin/sh\nsleep 5\n' },
    [{ ...HOOKS[0], timeout_seconds: 1 }]);
  assert.equal(call(s, ['hooks', 'after-code-map']).status, 1);
  assert.deepEqual(records(s).hooks[0], { name: 'map.sh', index: 0, at: 'after-code-map',
    kind: 'check', required: true, verdict: 'red', cause: 'it ran past its limit of 1 seconds',
    exit_code: -1, reviewer: 'hook-0', findings: [{ id: 'f1', severity: 'blocking',
      quote: 'scripts/map.sh', problem: 'it ran past its limit of 1 seconds',
      fix: 'Change the work so that the hook map.sh passes.',
      proof: 'failing check: hook map.sh ran past its limit of 1 seconds',
      point: 'The hook map.sh failed: it ran past its limit of 1 seconds.' }] });
});

// ended writes to the ledger of a new session a done row of step id, of workflow, in session 1
// of run_1, and with record a record of the hooks at the point, and returns the status and the
// output of its end check. The output has one finding that the module of the stack adds, as the
// session has no acceptance lock.
function ended(id, workflow, record) {
  const s = session();
  fs.mkdirSync(path.join(s.root, '.reports'), { recursive: true });
  fs.writeFileSync(path.join(s.root, '.reports', 'build-ledger.json'), JSON.stringify({
    steps: [{ id, pass: 1, kind: id.split(':')[0], workflow, run: 'run_1', session: 1,
      state: 'done' }], escalations: [] }));
  if (record) {
    fs.writeFileSync(path.join(s.root, '.reports', 'hooks-1.json'), JSON.stringify({
      session: 1, hooks: [{ at: record }] }));
  }
  let out = '';
  const env = { ...process.env };
  delete env.QORY_SESSION;
  const status = main(['end', s.root], { plugin: s.plugin, cwd: s.cwd, artifacts: [s.root], env,
    out: { write: (text) => { out += text; } }, err: { write: (text) => { out += text; } } });
  return { status, out };
}

test('the end check fails a session that reached a point inside it with no record', () => {
  for (const [id, workflow, point] of [['deliverable:d-1', 'implement-plan', 'after-deliverable'],
    ['plan', 'plan-implementation', 'after-code-map']]) {
    const missing = ended(id, workflow, null);
    assert.equal(missing.status, 1, missing.out);
    assert.match(missing.out, new RegExp(`^Run checks\\.cjs hooks ${point}, which the session ` +
      'reached with no record of its hooks\\.$', 'm'));
    assert.match(missing.out, /: 2 findings; check 1 of 3\./);
    // A session with a record at the point needs no more.
    const recorded = ended(id, workflow, point);
    assert.doesNotMatch(recorded.out, /checks\.cjs hooks/);
    assert.match(recorded.out, /: 1 finding; check 1 of 3\./);
  }
  // A step that reaches no point needs no record.
  assert.match(ended('fix:f1', 'implement-plan', null).out, /: 1 finding; check 1 of 3\./);
});
