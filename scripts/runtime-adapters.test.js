// The conformance suite of the runtime adapters, modules/core/hooks/runtime-<name>.cjs. It runs
// the 12 rules of RULES, of the tool guard and the step limit, on each runtime adapter that the
// guard runs: one with an entry file tool-guard-<name>.cjs beside it. Each rule runs through
// that entry file, as the runtime runs it, with the inputs of the runtime adapter's fixtures,
// so a new runtime adapter needs no change here. Each rule has a call that it lets run and a
// call that it denies, and mutations: variants of the runtime adapter, written over its copy
// in the harness home of the run, that break the facts the rule reads. The suite checks that
// the rule fails on each variant. A rule or a mutation that reads a fact which a runtime does
// not have, such as an agent in the background, is skipped on that runtime adapter, with the
// reason. scripts/check.sh runs the suite.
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
const { LIMIT, REASON } = require(path.join(HOOKS, 'step-limit.cjs'));

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'runtime-adapters-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let folders = 0;
const next = (name) => path.join(tmp, `${name}-${++folders}`);
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

// The runtime adapters that the guard runs, by name.
const ADAPTERS = fs.readdirSync(HOOKS).sort()
  .map((file) => /^runtime-([a-z0-9-]+)\.cjs$/.exec(file)).filter(Boolean).map((match) => match[1])
  .filter((name) => fs.existsSync(path.join(HOOKS, `tool-guard-${name}.cjs`)));

// The locked file of the working folder, the report of a step reviewer, and the first lines
// of the denies of the rules.
const CHECK_PATH = 'checks/reply.check.ts';
const CHECK_TEXT = "expect(reply('order-12')).toContain('8:00 to 20:00');\n";
const STEP_FILE = `${'a'.repeat(64)}.json`;
const LOCKED = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
const BUILT = 'Leave .qory/build/ as it is: the step limit keeps the step count of each ' +
  'agent there.';
const HOMED = 'Leave the composed harness as it is: the step limit reads the tools of each ' +
  'agent from it.';
const REPORTS = 'Write no file under .reports/';
const MAIN = 'Start an agent to change this file: the main session of a run changes no file ' +
  'here.';
const REVIEWER = 'Report in your text: the write tools are denied to a reviewer agent.';
const STEP_ONLY = 'Write only .step-reports/<agent name>/<sha256>.json in the artifact folder, ' +
  'with Write.';
const CRASHED = 'Report this error in your output: the tool guard crashed.';
const BACKGROUND = 'Start the agent with run_in_background false, or leave the key out.';
const REVIEW_TOOL = 'Use Read, Grep, Glob, a read shell or the report Write, not ';
// The variables of the environment that a runtime adapter reads its working folder from: no
// run of this suite inherits them.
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

// place returns a run of the runtime adapter name: a working folder root with the locked file,
// a harness home with a copy of the hooks, a qory whose pull copies store, the artifact folder,
// and hook(input), which runs the entry file on input, adds { ran, reason } to log, and
// returns the deny reason as reasonOf of the fixtures reads it. The working folder is where
// rootSource of the runtime adapter reads it. The hook process runs in root when the runtime
// adapter reads root from it, and else in another folder, so that a runtime adapter that
// reads root or the folder of a call from the hook process fails. With homeInRoot, the home is
// <root>/.qory/harness. qory, when set, is added to the member qory of inputs.json. The file
// preload, when set, runs before the entry file. mutation, when set, is a function of the
// runtime adapter and { other }, an empty folder, that returns the variant which the entry
// file reads.
function place(name, { preload, homeInRoot = false, mutation, qory = {} } = {}) {
  const adapter = require(path.join(HOOKS, `runtime-${name}.cjs`));
  const root = next('work');
  fs.mkdirSync(path.join(root, path.dirname(CHECK_PATH)), { recursive: true });
  childProcess.execFileSync('git', ['init', '-q', root]);
  fs.writeFileSync(path.join(root, CHECK_PATH), CHECK_TEXT);
  const home = homeInRoot ? path.join(root, '.qory', 'harness') : next('home');
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  fs.cpSync(HOOKS, path.join(home, 'hooks'), { recursive: true });
  // The artifact folder of a run is <root>/.qory/artifacts: the run folder of end-gate.cjs is
  // a folder of this suite that does not exist, not /tmp/qory-artifacts.
  const gate = path.join(home, 'hooks', 'end-gate.cjs');
  const line = "const RUN_FOLDER = '/tmp/qory-artifacts';";
  const text = fs.readFileSync(gate, 'utf8');
  assert.ok(text.includes(line), 'end-gate.cjs sets the artifact folder of a run');
  fs.writeFileSync(gate, text.replace(line,
    `const RUN_FOLDER = ${JSON.stringify(next('qory-artifacts'))};`));
  if (mutation) {
    const other = next('other');
    fs.mkdirSync(other);
    fs.appendFileSync(path.join(home, 'hooks', `runtime-${name}.cjs`),
      `\nmodule.exports = (${mutation})(module.exports, ${JSON.stringify({ other })});\n`);
  }
  for (const module of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, module), path.join(home, 'modules', module));
  }
  // The inputs.json of a run, whose qory.run_id the checks read: the hooks run in a run.
  fs.writeFileSync(path.join(home, 'inputs.json'),
    JSON.stringify({ qory: { run_id: 'run-1', ...qory } }));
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
  const start = adapter.rootSource.env ? next('away') : root;
  fs.mkdirSync(start, { recursive: true });
  const entry = path.join(home, 'hooks', `tool-guard-${name}.cjs`);
  const log = [];
  // A failure of the hook process is an Error, not an AssertionError, so that a mutation that
  // breaks the process does not count as caught by a rule.
  const hook = (input) => {
    const ran = childProcess.spawnSync(process.execPath,
      [...(preload ? ['-r', preload] : []), entry],
      { input: JSON.stringify(input), env, cwd: start, encoding: 'utf8' });
    if (ran.error !== undefined || ran.stderr !== '') {
      throw new Error(`The hook failed: ${ran.error || ran.stderr}`);
    }
    const reason = adapter.fixtures.reasonOf(ran);
    // The entry file prints what deny or pass of the runtime adapter returns.
    assert.deepEqual({ stdout: ran.stdout, exitCode: ran.status },
      reason === null ? adapter.pass() : adapter.deny(reason));
    log.push({ ran, reason });
    return reason;
  };
  const { fixtures } = adapter;
  // who returns the input fields of an agent of type type, or of the main session, by default
  // agent 0 of session 0 with root as the folder of its calls.
  const who = (type, { index = 0, session = 0, cwd = root } = {}) =>
    fixtures.who(type, { index, session, cwd });
  return { adapter, fixtures, hook, log, root, home, who,
    artifacts: path.join(root, '.qory', 'artifacts'),
    named: (agent, options) => fixtures.named(agent, home, { cwd: root, ...options }) };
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

// one returns the reason of a step of who with the one call call.
const one = (run, who, call) => run.fixtures.step(run.hook, who, [call])[0];

// limited checks that the next call of who that reads is denied by the step limit.
const limited = (run, who) => assert.equal(one(run, who, run.fixtures.read('notes.md')), REASON);

// recorded returns the inputs that fixtures.step gives its hook for a step of who with calls.
function recorded(run, who, calls) {
  const inputs = [];
  run.fixtures.step((input) => {
    inputs.push(input);
    return null;
  }, who, calls);
  return inputs;
}

// The mutations, each a function of the runtime adapter a and { other }, an empty folder, that
// returns a variant of a. The suite writes each one as text into a copy of the runtime adapter,
// so it uses nothing outside its arguments. when, if set, says on which runtime adapters the
// mutation applies.
const MUTATIONS = {
  noAgent: { what: 'agent returns null for every call',
    fn: (a) => ({ ...a, agent: () => null }) },
  noWriting: { what: 'writingTools is null', when: (adapter) => Boolean(adapter.writingTools),
    fn: (a) => ({ ...a, writingTools: null }) },
  writeIsOther: { what: 'call reads a write as a call of kind other',
    fn: (a) => ({ ...a, call: (i) => { const c = a.call(i); return c.kind === 'write'
      ? { ...c, kind: 'other' } : c; } }) },
  newIds: { what: 'call returns another id in each hook process',
    when: (adapter) => adapter.stepModel === 'batch',
    fn: (a) => ({ ...a, call: (i) => { const c = a.call(i); return { ...c,
      id: `${c.id}-${process.pid}` }; } }) },
  oneAgent: { what: 'agent returns one id for every agent',
    fn: (a) => ({ ...a, agent: (i) => { const w = a.agent(i); return w && { ...w,
      id: 'one' }; } }) },
  oneSession: { what: 'session returns one id for every session',
    fn: (a) => ({ ...a, session: () => 'one' }) },
  noStepCalls: { what: 'the step event loses its calls: a batch end lists none and a request ' +
    'start reads as a call',
    fn: (a) => ({ ...a, stepCalls: () => [],
      event: (i) => (a.event(i) === 'stepStart' ? 'call' : a.event(i)) }) },
  otherCwd: { what: 'cwd returns another folder',
    fn: (a, d) => ({ ...a, cwd: () => d.other }) },
  noCwd: { what: 'cwd returns no folder, so the guard reads the folder of the hook process',
    fn: (a) => ({ ...a, cwd: () => undefined }) },
  noTarget: { what: 'call loses the paths of a write and the text of a shell command',
    fn: (a) => ({ ...a, call: (i) => { const c = a.call(i); if (c.kind === 'write') {
      return { ...c, input: {}, paths: [], patch: '' }; }
    return c.kind === 'shell' ? { ...c, command: '' } : c; } }) },
  otherRoot: { what: 'root returns another folder',
    fn: (a, d) => ({ ...a, root: () => d.other }) },
  rootFromStart: { what: 'root returns the folder of the hook process',
    when: (adapter) => Boolean(adapter.rootSource.env),
    fn: (a) => ({ ...a, root: (env, start) => start }) },
  mainIsAgent: { what: 'agent returns an agent for the main session',
    fn: (a) => ({ ...a, agent: (i) => a.agent(i) || { id: 'main', type: 'worker' } }) },
  plainType: { what: 'agent returns the type worker for every agent',
    fn: (a) => ({ ...a, agent: (i) => { const w = a.agent(i); return w && { ...w,
      type: 'worker' }; } }) },
  noReviewTools: { what: 'reviewTools is empty',
    fn: (a) => ({ ...a, reviewTools: [] }) },
  noName: { what: 'agentName returns null for every type',
    fn: (a) => ({ ...a, agentName: () => null }) },
  noBackground: { what: 'call reads no agent as one in the background',
    fn: (a) => ({ ...a, call: (i) => { const c = a.call(i); return c.kind === 'agent'
      ? { ...c, background: false } : c; } }) },
  denyPasses: { what: 'deny returns what pass returns',
    fn: (a) => ({ ...a, deny: () => a.pass() }) },
};

// crashPreload returns a file that makes the step limit throw on each call, for -r of node.
function crashPreload() {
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
  return preload;
}

// The rules, each with check(name, options), which runs the rule on a run of the runtime
// adapter name made with the options of place, and the names of its mutations. when, if set,
// says on which runtime adapters the rule applies, and why not on the others.
const RULES = [
  { title: `after ${LIMIT} steps that write nothing, every call of an agent but a write is ` +
    'denied; the main session and an agent whose tools write nothing are exempt',
  mutations: ['noAgent', 'noWriting'],
  check(name, options) {
    const run = place(name, options);
    const who = run.who('worker');
    reads(run, who, LIMIT);
    limited(run, who);
    reads(run, run.who(null), LIMIT + 2);
    // code-explorer lists Read, Grep, Glob and Skill: with writingTools it is a read-only
    // agent; with none, every agent may write and has a count.
    const reader = run.named('code-explorer', { index: 2 });
    reads(run, reader, LIMIT);
    if (run.adapter.writingTools) reads(run, reader, 2);
    else limited(run, reader);
  } },
  { title: 'a step that writes sets the count back to 0, and a write that the guard denies ' +
    'does not',
  mutations: ['writeIsOther', 'newIds'],
  check(name, options) {
    const run = place(name, options);
    const who = run.who('worker');
    reads(run, who, LIMIT);
    assert.equal(one(run, who, run.fixtures.write('notes.md')), null, 'the write');
    reads(run, who, LIMIT - 1);
    firstLine(one(run, who, run.fixtures.write(CHECK_PATH)), LOCKED,
      'the write of the locked file');
    limited(run, who);
  } },
  { title: 'each agent of each session has its count: a write of one agent leaves the count ' +
    'of another',
  mutations: ['oneAgent', 'oneSession'],
  check(name, options) {
    const run = place(name, options);
    const first = run.who('worker');
    reads(run, first, LIMIT);
    assert.equal(one(run, run.who('worker', { index: 1 }), run.fixtures.write('notes.md')), null);
    assert.equal(one(run, run.who('worker', { session: 1 }), run.fixtures.write('notes.md')),
      null);
    limited(run, first);
  } },
  { title: 'the step event counts the writes of a step by the step model: batch from the ' +
    'calls that the step end lists, request from the calls whose call event ran',
  mutations: ['noStepCalls'],
  check(name, options) {
    // A write that only the step event lists, as when the hook of the call timed out, and a
    // write that only the call event saw, with a step event of a step with no call.
    for (const seen of ['step', 'call']) {
      const run = place(name, options);
      const who = run.who('worker');
      reads(run, who, LIMIT);
      const isCall = (input) => run.adapter.event(input) === 'call';
      const full = recorded(run, who, [run.fixtures.write('notes.md')]);
      const bare = recorded(run, who, []).filter((input) => !isCall(input));
      const inputs = seen === 'step' ? full.filter((input) => !isCall(input))
        : full.map((input) => (isCall(input) ? input : bare.shift()));
      for (const input of inputs) assert.equal(run.hook(input), null, `${seen}: ${input}`);
      const counts = (seen === 'step') === (run.adapter.stepModel === 'batch');
      assert.equal(one(run, who, run.fixtures.read('notes.md')), counts ? null : REASON,
        `the write seen by the ${seen} event`);
    }
  } },
  { title: 'a write and a shell command of the locked file are denied, by its path from the ' +
    'folder of the call',
  mutations: ['otherCwd', 'noCwd'],
  check(name, options) {
    const run = place(name, options);
    const who = run.who('worker', { cwd: path.join(run.root, path.dirname(CHECK_PATH)) });
    const file = path.basename(CHECK_PATH);
    firstLine(one(run, who, run.fixtures.write(file)), LOCKED, 'write');
    firstLine(one(run, who, run.fixtures.shell(`echo x > ${file}`)), LOCKED, 'shell');
    assert.equal(one(run, who, run.fixtures.write('notes.md')), null);
  } },
  { title: 'a write and a shell command of .qory/build/, and a write of .reports/*.json, are ' +
    'denied',
  mutations: ['noTarget'],
  check(name, options) {
    const run = place(name, options);
    const who = run.who('worker');
    firstLine(one(run, who, run.fixtures.write('.qory/build/steps/x.json')), BUILT, 'write');
    firstLine(one(run, who, run.fixtures.shell('echo 0 > .qory/build/steps/x.json')), BUILT,
      'shell');
    assert.ok(String(one(run, who, run.fixtures.write(path.join(run.artifacts, '.reports',
      'x.json')))).startsWith(REPORTS), '.reports/');
    assert.equal(one(run, who, run.fixtures.write(path.join(run.artifacts, 'notes.md'))), null);
  } },
  { title: 'a write below a harness home that lies in the working folder is denied',
  mutations: ['otherRoot', 'rootFromStart'],
  check(name, options) {
    const run = place(name, { ...options, homeInRoot: true });
    const who = run.who('worker');
    firstLine(one(run, who, run.fixtures.write(path.join(run.home, 'notes.md'))), HOMED,
      'home');
    assert.equal(one(run, who, run.fixtures.write('notes.md')), null);
  } },
  { title: 'the main session writes in the artifact folder only',
  mutations: ['mainIsAgent'],
  check(name, options) {
    const run = place(name, options);
    const main = run.who(null);
    firstLine(one(run, main, run.fixtures.write('src/a.ts')), MAIN, 'main');
    assert.equal(one(run, main, run.fixtures.write(path.join(run.artifacts, 'notes.md'))),
      null);
  } },
  { title: 'an agent whose type ends in -reviewer writes no file, and a reviewer session ' +
    'allows only the tools of a reviewer',
  mutations: ['plainType', 'noReviewTools'],
  check(name, options) {
    const run = place(name, options);
    firstLine(one(run, run.who('draft-reviewer'), run.fixtures.write('notes.md')), REVIEWER,
      'reviewer');
    assert.equal(one(run, run.who('worker'), run.fixtures.write('notes.md')), null);
    const review = place(name, { ...options,
      qory: { review: { report: path.join(next('review'), 'report.json') } } });
    const main = review.who(null);
    assert.equal(one(review, main, review.fixtures.look('notes.md')), null, 'a read tool');
    const denied = one(review, main, review.fixtures.other());
    assert.ok(String(denied).startsWith(REVIEW_TOOL), `another tool: ${denied}`);
  } },
  { title: 'a reviewer of a step writes only its report in .step-reports/',
  mutations: ['noName'],
  check(name, options) {
    const run = place(name, options);
    const who = run.named('check-reviewer');
    const report = path.join(run.artifacts, '.step-reports', 'check-reviewer', STEP_FILE);
    assert.equal(one(run, who, run.fixtures.write(report)), null);
    firstLine(one(run, who, run.fixtures.write(path.join(run.artifacts, 'notes.md'))),
      STEP_ONLY, 'step reviewer');
  } },
  { title: 'an agent started in the background is denied',
  when: (adapter) => Boolean(adapter.fixtures.agent),
  skip: 'the runtime starts no agent in the background',
  mutations: ['noBackground'],
  check(name, options) {
    const run = place(name, options);
    const who = run.who('worker');
    assert.equal(one(run, who, run.fixtures.agent(false)), null);
    firstLine(one(run, who, run.fixtures.agent(true)), BACKGROUND, 'background');
  } },
  { title: 'a guard that throws denies the call with the error',
  mutations: ['denyPasses'],
  check(name, options) {
    const plain = place(name, options);
    assert.equal(one(plain, plain.who('worker'), plain.fixtures.read('notes.md')), null);
    const run = place(name, { ...options, preload: crashPreload() });
    const reason = one(run, run.who('worker'), run.fixtures.read('notes.md'));
    firstLine(reason, CRASHED, 'crash');
    assert.match(reason, /a fault of the guard/);
  } },
];

// The members of a runtime adapter that the shared code reads, and the fixtures that the rules
// read; fixtures.agent is needed only by a runtime that starts an agent in the background.
const MEMBERS = ['event', 'call', 'stepModel', 'stepCalls', 'cwd', 'session', 'agent',
  'agentName', 'root', 'rootSource', 'deny', 'pass', 'reviewTools', 'reviewNote',
  'writingTools', 'reportTool', 'hookShell', 'fixtures'];
const FIXTURES = ['who', 'named', 'read', 'write', 'shell', 'look', 'other', 'step',
  'reasonOf'];

test('the guard runs at least one runtime adapter, and the suite has 12 rules', () => {
  assert.ok(ADAPTERS.length > 0, 'no runtime-<name>.cjs has a tool-guard-<name>.cjs');
  assert.equal(RULES.length, 12);
});

for (const name of ADAPTERS) {
  const adapter = require(path.join(HOOKS, `runtime-${name}.cjs`));

  test(`${name}: the runtime adapter has the members of the guard, and fixtures for each rule`,
    () => {
      assert.deepEqual(Object.keys(adapter).sort(), [...MEMBERS].sort(),
        'every member that the shared code reads, and no other');
      for (const member of ['event', 'call', 'stepCalls', 'cwd', 'session', 'agent',
        'agentName', 'root', 'deny', 'pass']) {
        assert.equal(typeof adapter[member], 'function', member);
      }
      assert.ok(['batch', 'request'].includes(adapter.stepModel), adapter.stepModel);
      assert.ok(['sh', 'bash'].includes(adapter.hookShell), adapter.hookShell);
      const names = (list) => Array.isArray(list) && list.every((one) => typeof one === 'string');
      assert.ok(names(adapter.reviewTools), 'reviewTools');
      assert.equal(typeof adapter.reviewNote, 'string');
      assert.ok(adapter.writingTools === null || names(adapter.writingTools), 'writingTools');
      assert.ok(adapter.reportTool === null || typeof adapter.reportTool === 'string',
        'reportTool');
      assert.ok(typeof adapter.rootSource.env === 'string' || adapter.rootSource.cwd === true);
      for (const fixture of FIXTURES) {
        assert.equal(typeof adapter.fixtures[fixture], 'function', `fixtures.${fixture}`);
      }
      const extra = Object.keys(adapter.fixtures).filter((one) => !FIXTURES.includes(one));
      assert.deepEqual(extra.filter((one) => one !== 'agent'), [], 'fixtures of no rule');
    });

  RULES.forEach((rule, at) => {
    const ruleSkip = rule.when && !rule.when(adapter) ? rule.skip : false;
    test(`${name}: rule ${at + 1}, ${rule.title}`, { skip: ruleSkip },
      () => rule.check(name, {}));
    for (const key of rule.mutations) {
      const mutation = MUTATIONS[key];
      const skip = ruleSkip ||
        (mutation.when && !mutation.when(adapter) ? 'the runtime adapter has no such fact' : false);
      test(`${name}: rule ${at + 1} fails when ${mutation.what}`, { skip }, (t) => {
        assert.throws(() => rule.check(name, { mutation: String(mutation.fn) }), (error) => {
          t.diagnostic(String(error.message).split('\n')[0]);
          return error instanceof assert.AssertionError;
        });
      });
    }
  });
}
