// Tests of the workflow hooks at a point inside a session: the verb hooks of the checks script
// of running-a-workflow, which runs the hooks of one point and records them. scripts/check.sh
// runs them.
'use strict';

const assert = require('node:assert/strict');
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
];

// session returns a session in a run: a composed home with HOOKS in its hooks.json, a working
// folder with the hooks' programs, and an artifact folder in it.
let sessions = 0;
function session() {
  const dir = path.join(tmp, `session-${++sessions}`);
  const plugin = composed.runHome(path.join(dir, 'home'));
  fs.writeFileSync(path.join(dir, 'home', 'hooks.json'), JSON.stringify({ hooks: HOOKS }));
  const cwd = path.join(dir, 'work');
  fs.mkdirSync(path.join(cwd, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(cwd, 'scripts', 'map.sh'),
    '#!/bin/sh\necho "mapped $HOME ${QORY_SESSION:-none}" > map.txt\n', { mode: 0o755 });
  fs.writeFileSync(path.join(cwd, 'scripts', 'lint.sh'),
    '#!/bin/sh\necho "lint $1: 2 problems"\nexit 1\n', { mode: 0o755 });
  const root = path.join(cwd, '.qory', 'artifacts');
  fs.mkdirSync(root, { recursive: true });
  return { plugin, cwd, root };
}

// call runs checks.cjs with argv in s, as session 2 of the run, and returns its status and output.
function call(s, argv) {
  let out = '';
  let err = '';
  const status = main(argv, { plugin: s.plugin, cwd: s.cwd, artifacts: [s.root],
    env: { ...process.env, QORY_SESSION: '2' },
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

  const linted = call(s, ['hooks', 'after-deliverable']);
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

test('hooks at a point with no hook runs and records nothing', () => {
  const s = session();
  const none = call(s, ['hooks', 'after-plan']);
  assert.equal(none.status, 0);
  assert.equal(none.out, 'Ran no hook: hooks.json lists none at after-plan.\n');
  assert.equal(fs.existsSync(path.join(s.root, '.reports')), false);
});
