// The conformance suite of the runtime adapters, modules/core/hooks/runtime-<name>.cjs. It runs
// each rule of the tool guard and the step limit on each adapter that the guard runs: one with
// an entry file tool-guard-<name>.cjs beside it. Each rule runs through that entry file, as the
// runtime runs it, with the inputs of the adapter's fixtures, so a new adapter needs no change
// here. scripts/check.sh runs the suite.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const MODULES = path.join(__dirname, '..', 'modules');
const HOOKS = path.join(MODULES, 'core', 'hooks');
const TESTDATA = path.join(MODULES, 'software-factory', 'testdata');
const { LIMIT, limitReason } = require(path.join(HOOKS, 'step-limit.cjs'));

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'runtime-adapters-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let folders = 0;
const next = (name) => path.join(tmp, `${name}-${++folders}`);
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

// The adapters that the guard runs, by name.
const ADAPTERS = fs.readdirSync(HOOKS).sort()
  .map((file) => /^runtime-([a-z0-9-]+)\.cjs$/.exec(file)).filter(Boolean).map((match) => match[1])
  .filter((name) => fs.existsSync(path.join(HOOKS, `tool-guard-${name}.cjs`)));

// The locked file of the working folder, and the first lines of the denies of the rules.
const CHECK_PATH = 'checks/reply.check.ts';
const CHECK_TEXT = "expect(reply('order-12')).toContain('8:00 to 20:00');\n";
const LOCKED = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
const BUILT = 'Leave .qory/build/ as it is: the step limit keeps the step count of each ' +
  'agent there.';
const CRASHED = 'Report this error in your output: the tool guard crashed.';
// The variables of the environment that an adapter reads its working folder from: no run of
// this suite inherits them.
const ROOT_VARIABLES = ADAPTERS.map((name) => require(path.join(HOOKS, `runtime-${name}.cjs`)))
  .map((adapter) => adapter.rootSource && adapter.rootSource.env).filter(Boolean);

// store returns a folder with the artifacts of a run that a pull copies: the testdata and
// version 1 of acceptance-lock, which locks CHECK_PATH.
function store() {
  const root = next('store');
  fs.cpSync(TESTDATA, root, { recursive: true });
  const lock = { criteria: { version: 1 }, start_commit: '5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e',
    commit: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
    checks: [{ criterion: 'ac-4', path: CHECK_PATH, command: `npm test -- ${CHECK_PATH}`,
      failed_with: 1, sha256: sha(CHECK_TEXT) }] };
  const text = JSON.stringify(lock, null, 2);
  const file = path.join(root, 'acceptance-lock', 'main', 'v1', 'acceptance-lock.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  index.artifacts.push({ type: 'acceptance-lock', name: 'main', stage_id: 'st_6ns22c4pav',
    approved_version: null, newest_version: 1, changed_after_approval: false,
    versions: [{ id: 'av_lock1', number: 1, writer: { kind: 'run', run_id: 'run_7c3k1' },
      cancelled: false, stage_id: 'st_6ns22c4pav', note: null, at: '2026-11-15T09:00:00Z',
      approvals: [], files: [{ filename: 'acceptance-lock.json', content_type: 'application/json',
        size: Buffer.byteLength(text), sha256: sha(text) }] }] });
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index, null, 2));
  return root;
}

// place returns a run of the adapter name: a working folder with the locked file, a harness
// home with a copy of the hooks, a qory whose pull copies store, and hook(input), which runs
// the entry file on input, with the working folder where rootSource of the adapter reads it,
// adds { ran, reason } to log, and returns the deny reason as reasonOf of the fixtures reads
// it. The file preload, when set, runs before the entry file.
function place(name, { preload } = {}) {
  const adapter = require(path.join(HOOKS, `runtime-${name}.cjs`));
  const root = next('work');
  fs.mkdirSync(path.join(root, path.dirname(CHECK_PATH)), { recursive: true });
  childProcess.execFileSync('git', ['init', '-q', root]);
  fs.writeFileSync(path.join(root, CHECK_PATH), CHECK_TEXT);
  const home = next('home');
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  fs.cpSync(HOOKS, path.join(home, 'hooks'), { recursive: true });
  // The artifact folder of a run is a folder of this suite, not /tmp/qory-artifacts.
  const gate = path.join(home, 'hooks', 'end-gate.cjs');
  const line = "const RUN_FOLDER = '/tmp/qory-artifacts';";
  const text = fs.readFileSync(gate, 'utf8');
  assert.ok(text.includes(line), 'end-gate.cjs sets the artifact folder of a run');
  fs.writeFileSync(gate, text.replace(line,
    `const RUN_FOLDER = ${JSON.stringify(next('qory-artifacts'))};`));
  for (const module of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, module), path.join(home, 'modules', module));
  }
  // The inputs.json of a run, whose qory.run_id the checks read: the hooks run in a run.
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run-1' } }));
  const bin = next('bin');
  const pulled = next('pulled');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'qory'), `#!/bin/sh
[ "$1 $2" = 'artifact pull' ] || exit 9
mkdir -p '${pulled}'
cp -R '${store()}/.' '${pulled}/'
echo '${pulled}'
`, { mode: 0o755 });
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    QORY_RUN_ID: 'run-1', QORY_RUN_REPOSITORIES: 'example-org/shop', QORY_HARNESS_HOME: home };
  for (const variable of ROOT_VARIABLES) delete env[variable];
  if (adapter.rootSource.env) env[adapter.rootSource.env] = root;
  const entry = path.join(home, 'hooks', `tool-guard-${name}.cjs`);
  const log = [];
  const hook = (input) => {
    const ran = childProcess.spawnSync(process.execPath,
      [...(preload ? ['-r', preload] : []), entry],
      { input: JSON.stringify({ cwd: root, ...input }), env, cwd: root, encoding: 'utf8' });
    assert.equal(ran.error, undefined, String(ran.error));
    assert.equal(ran.stderr, '', ran.stderr);
    const reason = adapter.fixtures.reasonOf(ran);
    log.push({ ran, reason });
    return reason;
  };
  return { adapter, fixtures: adapter.fixtures, hook, log };
}

// firstLine checks that the first line of reason is start.
const firstLine = (reason, start, what) => assert.equal(String(reason).split('\n')[0], start,
  `${what}: ${reason}`);

// reads runs steps steps of who in which each call reads, and checks that none is denied.
function reads(run, who, steps) {
  for (let at = 1; at <= steps; at += 1) {
    assert.deepEqual(run.fixtures.step(run.hook, who, [run.fixtures.read('notes.md')]), [null],
      `step ${at}`);
  }
}

test('the guard runs at least one adapter', () => {
  assert.ok(ADAPTERS.length > 0, 'no runtime-<name>.cjs has a tool-guard-<name>.cjs');
});

for (const name of ADAPTERS) {
  test(`${name}: the adapter has the members of the guard and fixtures for each rule`, () => {
    const adapter = require(path.join(HOOKS, `runtime-${name}.cjs`));
    for (const member of ['event', 'call', 'agent', 'agentName', 'root', 'deny', 'pass']) {
      assert.equal(typeof adapter[member], 'function', member);
    }
    assert.ok(['batch', 'request'].includes(adapter.stepModel), adapter.stepModel);
    if (adapter.stepModel === 'batch') assert.equal(typeof adapter.stepCalls, 'function');
    assert.ok(['sh', 'bash'].includes(adapter.hookShell), adapter.hookShell);
    assert.ok(Array.isArray(adapter.reviewTools));
    assert.ok(adapter.rootSource.env || adapter.rootSource.cwd === true);
    for (const fixture of ['who', 'read', 'write', 'shell', 'step', 'reasonOf']) {
      assert.equal(typeof (adapter.fixtures || {})[fixture], 'function', `fixtures.${fixture}`);
    }
  });

  test(`${name}: after ${LIMIT} steps that write nothing, every call of the agent but a write is ` +
    'denied, and the main session is exempt', () => {
    const run = place(name);
    const who = run.fixtures.who('worker');
    reads(run, who, LIMIT);
    const [limited] = run.fixtures.step(run.hook, who, [run.fixtures.read('notes.md')]);
    assert.equal(limited, limitReason(run.adapter.limitUnit));
    reads(run, run.fixtures.who(null), LIMIT + 2);
  });

  test(`${name}: a step that writes sets the count back to 0`, () => {
    const run = place(name);
    const who = run.fixtures.who('worker');
    reads(run, who, LIMIT);
    assert.deepEqual(run.fixtures.step(run.hook, who, [run.fixtures.write('notes.md')]), [null]);
    reads(run, who, LIMIT);
  });

  test(`${name}: a write that the guard denies does not set the count back`, () => {
    const run = place(name);
    const who = run.fixtures.who('worker');
    reads(run, who, LIMIT - 1);
    const [denied] = run.fixtures.step(run.hook, who, [run.fixtures.write(CHECK_PATH)]);
    firstLine(denied, LOCKED, 'the write of the locked file');
    const [limited] = run.fixtures.step(run.hook, who, [run.fixtures.read('notes.md')]);
    assert.equal(limited, limitReason(run.adapter.limitUnit));
  });

  test(`${name}: the step event counts a write that no call event saw, by the step model`, () => {
    // A call whose hook did not run, as when the hook timed out: with stepModel batch the step
    // event lists the call and counts its write, with stepModel request the call has no line.
    const run = place(name);
    const who = run.fixtures.who('worker');
    reads(run, who, LIMIT);
    const stepOnly = (input) => (run.adapter.event(input) === 'call' ? null : run.hook(input));
    run.fixtures.step(stepOnly, who, [run.fixtures.write('notes.md')]);
    const [after] = run.fixtures.step(run.hook, who, [run.fixtures.read('notes.md')]);
    assert.equal(after, run.adapter.stepModel === 'batch' ? null
      : limitReason(run.adapter.limitUnit));
  });

  test(`${name}: a locked file and .qory/build/ are denied to a write and to the shell`, () => {
    const run = place(name);
    const who = run.fixtures.who('worker');
    const one = (call) => run.fixtures.step(run.hook, who, [call])[0];
    firstLine(one(run.fixtures.write(CHECK_PATH)), LOCKED, 'write');
    firstLine(one(run.fixtures.shell(`echo x > ${CHECK_PATH}`)), LOCKED, 'shell');
    firstLine(one(run.fixtures.write('.qory/build/steps/x.json')), BUILT, 'write');
    firstLine(one(run.fixtures.shell('echo 0 > .qory/build/steps/x.json')), BUILT, 'shell');
    assert.equal(one(run.fixtures.write('notes.md')), null);
  });

  test(`${name}: the entry file prints deny and pass of the adapter`, () => {
    const run = place(name);
    const who = run.fixtures.who('worker');
    const printed = ({ ran }) => ({ stdout: ran.stdout, exitCode: ran.status });
    const [reason] = run.fixtures.step(run.hook, who, [run.fixtures.write(CHECK_PATH)]);
    firstLine(reason, LOCKED, 'write');
    const denied = run.log.filter((one) => one.reason !== null);
    assert.equal(denied.length, 1);
    assert.deepEqual(printed(denied[0]), run.adapter.deny(reason));
    run.log.length = 0;
    assert.deepEqual(run.fixtures.step(run.hook, who, [run.fixtures.write('notes.md')]), [null]);
    assert.ok(run.log.length > 0);
    for (const one of run.log) assert.deepEqual(printed(one), run.adapter.pass());
  });

  test(`${name}: a guard that throws denies the call with the error`, () => {
    // The preload makes the step limit throw on each call.
    const preload = `${next('crash')}.js`;
    fs.writeFileSync(preload, `const Module = require('node:module');
const load = Module._load;
Module._load = function loadAndBreak(request, ...rest) {
  const loaded = load.call(this, request, ...rest);
  if (/step-limit\\.cjs$/.test(request)) {
    loaded.limited = () => { throw new Error('a fault of the guard'); };
  }
  return loaded;
};
`);
    const run = place(name, { preload });
    const [reason] = run.fixtures.step(run.hook, run.fixtures.who('worker'),
      [run.fixtures.read('notes.md')]);
    firstLine(reason, CRASHED, 'crash');
    assert.match(reason, /a fault of the guard/);
  });
}
