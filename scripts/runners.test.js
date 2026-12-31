// Tests of the check runners of running-a-software-workflow: run, scope, freeze, diff and
// probe, and the limits that they read. scripts/check.sh runs them. Each test makes a git
// checkout with a pulled build plan in .qory/artifacts and a test runner in tool/runner.js, a
// node script that writes JUnit XML, and calls the checks script as a session does.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const MODULES = path.join(__dirname, '../modules');
// JUNIT_LIB reads JUnit XML for the reader of the format junit of software-factory.
const JUNIT_LIB = path.join(MODULES, 'software-factory/result-readers/lib/junit.cjs');
const { main } = require(path.join(MODULES, 'core/skills/running-a-workflow/checks.cjs'));
const { watch } = require('./first-line.js');
const { shSpawn } = require('./sh-fakes.js');
const composed = require('./composed-home.js');
const SKILL = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
// laidOut has the repositories that layout of lib/second-run.cjs last returned, by the top
// folder of the checkout: the wrapped module gives them to folders.
const laidOut = new Map();
const SECOND_RUN = require.resolve(path.join(SKILL, 'lib/second-run.cjs'));
const secondRunOf = require(SECOND_RUN);
require.cache[SECOND_RUN].exports = (lib) => {
  const made = secondRunOf(lib);
  return { ...made, layout: (io, given) => {
    const repos = made.layout(io, given);
    laidOut.set(fs.realpathSync(given.top), repos);
    return repos;
  } };
};
const { pluginHome } = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/plugin.cjs'));
const { limits } = require(path.join(SKILL, 'lib/limits.cjs'));
const extensions = require(path.join(SKILL, 'lib/repository-settings.cjs'));
const secrets = require(path.join(SKILL, 'lib/secrets.cjs'));
const runLists = require(path.join(SKILL, 'lib/run-lists.cjs'));

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'runners-test-')));
// viaSh starts each fake program in tmp through /bin/sh; see scripts/sh-fakes.js.
const viaSh = shSpawn(tmp);
// freeze and probe make their folders in the system's temporary folder: here, this one.
const temporary = path.join(tmp, 'tmp');
fs.mkdirSync(temporary);
process.env.TMPDIR = temporary;
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// A token of the shape of a GitHub token, made at run time, so that no file of this
// repository contains one.
const TOKEN = `ghp_${'A1b2C3d4E5'.repeat(4)}`;

// The test runner of each checkout: it runs each test file of its arguments, or every file of
// tests/, and writes out/junit.xml. FAKE_MODE changes it: zero writes no test, skip skips one,
// skipfail skips one and fails one more in the first file, exit runs as real and then exits 1,
// nowrite writes no file, sleep never ends, once fails each test on the first call of the
// file FAKE_COUNT and passes later, and git writes the exit status of git rev-parse to
// FAKE_COUNT, then runs as real. copy writes to FAKE_COUNT which files the copy of a probe
// has, ref changes a ref of the repository at FAKE_REPO, status runs git status there with
// the untracked cache on, and pause waits FAKE_PAUSE ms, each then runs as real. The modes that write a fixed result file: many fails tests in 11 files,
// nofile fails a test with no file attribute, stuck fails every file and never ends with one
// file, other fails a test of tests/ok.test.js on the first call of FAKE_COUNT and passes it
// later alone, rename fails a test on the first call that passes later under another name,
// suite counts more tests than it has, and vitest and playwright fail each test on the first
// call of FAKE_COUNT and pass it later, with no file attribute and the path of the file as
// classname: vitest from the top of the checkout, playwright from tests/, its testDir. cut and
// cutfail fail every file, and alone, tests/b.test.js never ends and each other file passes
// with cut and fails again with cutfail.
// OOM is the code of a test tool that raises oom_kill of the memory.events file FAKE_OOM, as the
// kernel does when it ends a process for lack of memory: in each call, or with FAKE_OOM_AT only in
// that call, counted from 1.
const OOM = `
if (process.env.FAKE_OOM) {
  const calls = process.env.FAKE_OOM + '.calls';
  fs.appendFileSync(calls, 'x');
  const at = fs.readFileSync(calls, 'utf8').length;
  if ([undefined, String(at)].includes(process.env.FAKE_OOM_AT)) fs.writeFileSync(process.env.FAKE_OOM, 'oom 9\\noom_kill ' + at + '\\n');
}
`;
const RUNNER = `
const fs = require('fs');
const path = require('path');
${OOM}const mode = process.env.FAKE_MODE || 'real';
if (mode === 'git') {
  const ran = require('child_process').spawnSync('git', ['rev-parse', '--git-dir']);
  fs.writeFileSync(process.env.FAKE_COUNT, String(ran.status));
}
if (mode === 'copy') {
  fs.writeFileSync(process.env.FAKE_COUNT, JSON.stringify(['vendor/dep.js', 'vendor/x/.git', 'tests/a.test.js'].filter((one) => fs.existsSync(one))));
}
if (mode === 'ref') {
  require('child_process').spawnSync('git', ['-C', process.env.FAKE_REPO, 'update-ref', 'refs/heads/probe', 'HEAD']);
}
if (mode === 'status') {
  require('child_process').spawnSync('git', ['-C', process.env.FAKE_REPO, '-c', 'core.untrackedCache=true', 'status']);
}
if (mode === 'pause') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(process.env.FAKE_PAUSE));
const files = process.argv.slice(2).length ? process.argv.slice(2)
  : fs.readdirSync('tests').map((name) => 'tests/' + name);
// A later call of a run, after the first call made the file FAKE_COUNT, or a call with one
// path when FAKE_COUNT is not set.
let alone = process.argv.length === 3;
if (process.env.FAKE_COUNT && ['other', 'rename', 'vitest', 'playwright'].includes(mode)) {
  alone = fs.existsSync(process.env.FAKE_COUNT);
  fs.writeFileSync(process.env.FAKE_COUNT, 'ran');
}
const fixed = {
  many: () => Array.from({ length: 11 }, (x, at) => '<testcase name="m' + at + '" file="tests/m' + at + '.test.js"><failure/></testcase>'),
  nofile: () => ['<testcase name="n"><failure/></testcase>'],
  stuck: () => files.map((file) => '<testcase name="' + file + '" file="' + file + '"><failure/></testcase>'),
  cut: () => files.map((file) => '<testcase name="' + file + '" file="' + file + '">' + (alone ? '' : '<failure/>') + '</testcase>'),
  cutfail: () => fixed.stuck(),
  other: () => ['<testcase name="real" file="tests/ok.test.js">' + (alone && files[0] === 'tests/ok.test.js' ? '' : '<failure/>') + '</testcase>'],
  rename: () => ['<testcase name="' + (alone ? 'renamed' : 'first') + '" file="tests/a.test.js">' + (alone ? '' : '<failure/>') + '</testcase>'],
  vitest: () => files.map((file) => '<testcase classname="' + file + '" name="adds">' + (alone ? '' : '<failure/>') + '</testcase>'),
  playwright: () => files.map((file) => '<testcase classname="' + file.slice('tests/'.length) + '" name="adds">' + (alone ? '' : '<failure/>') + '</testcase>'),
  hook: () => ['<testcase classname="tests/a.test.js" name="tests/a.test.js"><failure message="' + (process.env.FAKE_MESSAGE || 'setup broke&#10;detail') + '"/></testcase>',
    ...['adds', 'subtracts'].map((name) => '<testcase classname="tests/a.test.js" name="' + name + '"><skipped/></testcase>')],
};
if (alone && (mode === 'stuck' || (mode.startsWith('cut') && files[0] === 'tests/b.test.js'))) setInterval(() => {}, 1000);
else if (fixed[mode] || mode === 'suite') {
  const cases = mode === 'suite' ? ['<testcase name="a" file="tests/a.test.js"/>'] : fixed[mode]();
  fs.mkdirSync('out', { recursive: true });
  fs.writeFileSync('out/junit.xml', '<testsuites><testsuite name="t"' + (mode === 'suite' ? ' tests="2"' : '') + '>' + cases.join('') + '</testsuite></testsuites>');
  process.exitCode = cases.some((one) => one.includes('<failure')) ? 1 : 0;
} else if (mode === 'sleep') setInterval(() => {}, 1000);
else if (mode !== 'nowrite') {
  let first = false;
  if (mode === 'once') {
    first = !fs.existsSync(process.env.FAKE_COUNT);
    fs.writeFileSync(process.env.FAKE_COUNT, 'ran');
  }
  const cases = mode === 'zero' ? [] : files.map((file) => {
    let failed = first;
    if (['real', 'git', 'copy', 'ref', 'status', 'pause', 'exit'].includes(mode)) {
      try { require(path.resolve(file)); } catch { failed = true; }
    }
    const body = ['skip', 'skipfail'].includes(mode) ? '<skipped/>'
      : failed ? '<failure message="x"/>' : '';
    return '<testcase name="' + file + '" file="' + file + '">' + body + '</testcase>';
  });
  if (mode === 'skipfail') {
    cases.push('<testcase name="failed" file="' + files[0] + '"><failure message="x"/></testcase>');
  }
  fs.mkdirSync('out', { recursive: true });
  fs.writeFileSync('out/junit.xml', '<testsuites><testsuite name="t">' + cases.join('') +
    '</testsuite></testsuites>');
  process.exitCode = mode === 'exit' || cases.some((one) => one.includes('<failure')) ? 1 : 0;
}
`;

const PLAN = (commands = {}) => {
  // row returns a row of the table: a targeted row with a command has the Test files `**`,
  // and a row with a Result file has the Result format junit.
  const row = (kind, command, result = 'none', source = 'repository: `package.json`') => {
    const tests = kind === 'targeted' && command !== 'none' ? '`**`' : 'none';
    const format = result === 'none' ? 'none' : 'junit';
    return `| ${kind} | ${command} | ${tests} | ${result} | ${format} | none | ${source} |`;
  };
  const kinds = {
    targeted: row('targeted', '`node tool/runner.js`', '`out/junit.xml`'),
    ...commands,
  };
  return [
    '## Summary', '', 'Two deliverables.', '', '## Deliverables', '',
    '| Id | Change | Criteria | Files | Check |', '|---|---|---|---|---|',
    '| d-1 | Add the sum. | ac-1 | `src/a.js`, `lib/` | `tests/a.test.js` |',
    '| d-2 | Change the settings. | ac-2 | `qory.yaml`, `hooks/` | `tests/a.test.js` |', '',
    '## Commands', '',
    '| Kind | Command | Test files | Result file | Result format | Rerun | Source |',
    '|---|---|---|---|---|---|---|',
    ...Object.values(kinds).filter(Boolean), '',
  ].join('\n');
};

const write = (dir, file, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};

function sh(cwd, ...args) {
  const ran = childProcess.spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  assert.equal(ran.status, 0, `git ${args.join(' ')}: ${ran.stderr}`);
  return ran.stdout.trim();
}

let count = 0;

// pulled writes the index.json of the artifact folder of dir as a pull writes it, with
// versions 1 to newest of build-plan.
function pulled(dir, newest) {
  const versions = Array.from({ length: newest }, (unused, at) => ({
    id: `ver_${at + 1}`, number: at + 1, writer: { kind: 'run', run_id: 'run_1' }, files: [],
  })).reverse();
  write(dir, '.qory/artifacts/index.json', JSON.stringify({ artifacts: [{
    type: 'build-plan', name: 'main', approved_version: null, newest_version: newest, versions,
  }] }));
}

// LINT is the lint command that the qory.yaml of a checkout sets, which commandsIn passes.
const LINT = { lint: 'node tool/lint.js' };
// NO_TOOL is a targeted row whose test tool does not exist.
const NO_TOOL = '| targeted | `no-such-tool-y` | `**` | `out/junit.xml` | junit | none | x |';

// checkout makes a checkout with one commit and the build plan as version 1 in
// .qory/artifacts, or with no build plan when plan is null, and returns its folder.
function checkout(plan = PLAN()) {
  count += 1;
  const dir = path.join(tmp, `c${count}`);
  newest = dir;
  const files = {
    'src/a.js': 'exports.add = (a, b) => a + b;\n',
    'tests/a.test.js': "if (require('../src/a.js').add(1, 2) !== 3) throw new Error('add');\n",
    'tool/runner.js': RUNNER,
    'tool/lint.js': 'process.exitCode = process.env.FAKE_LINT ? 2 : 0;\n',
    'qory.yaml': 'harness: {}\n',
    '.gitignore': '.qory/\n',
  };
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  sh(dir, 'init', '-q');
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'start');
  if (plan === null) {
    write(dir, '.qory/artifacts/index.json', JSON.stringify({ artifacts: [] }));
    return dir;
  }
  const version = path.join(dir, '.qory/artifacts/build-plan/main/v1');
  fs.mkdirSync(version, { recursive: true });
  fs.writeFileSync(path.join(version, 'build-plan.md'), plan);
  pulled(dir, 1);
  return dir;
}

const ENV = { PATH: process.env.PATH, HOME: process.env.HOME };

// bound binds home, a harness home or null for none, to env, as workflow-checks.cjs binds the
// home of the plugin folder of a verb, and returns env. lists is the run-lists.cjs that reads
// env, that of a copy of the skill for a copy.
function bound(env, home = null, lists = runLists) {
  lists.bindHome(env, home);
  return env;
}

// pluginIn returns the plugin folder of a verb in the harness home home, <home>/modules/core:
// its modules core and software-factory are links to those of this tree, as qory links them,
// so that a verb reads the lists of the run from <home>/inputs.json.
function pluginIn(home) {
  const modules = path.join(home, 'modules');
  fs.mkdirSync(modules, { recursive: true });
  for (const name of ['core', 'software-factory']) {
    if (!fs.existsSync(path.join(modules, name))) {
      fs.symlinkSync(path.join(MODULES, name), path.join(modules, name));
    }
  }
  return path.join(modules, 'core');
}

// inputsOf returns --inputs with the inputs.json of the harness home of plugin, a plugin folder
// that pluginIn returns: in a run, a verb that reads the build plan needs it.
const inputsOf = (plugin) => ['--inputs', path.join(plugin, '..', '..', 'inputs.json')];

// DECOY is a folder whose inputs.json has a review session, step results and a workflow, for
// the QORY_HARNESS_HOME of every call: the checks read the home of the plugin folder that they
// start from, so a test that passes with it passes as if the variable were not set.
const DECOY = composed.decoy(path.join(tmp, 'decoy-home'), { review_session: { reports: tmp },
  step_results: path.join(tmp, 'decoy-steps'), workflow: { name: 'write-acceptance-checks' },
  start_artifacts: path.join(tmp, 'decoy-artifacts') });

// NO_HOME is the plugin of a runtime, with the skills of this checkout, in no home that qory
// composed: no folder at or above it holds modules/core/qory-module.yaml.
const NO_HOME = composed.linkPlugin(path.join(tmp, 'bare', 'claude', 'plugin'));
// OUTSIDE is the plugin folder of a home that qory composed with no inputs.json: a session
// outside a run. The checkout's modules/core is in no home.
const OUTSIDE = composed.compose(path.join(tmp, 'outside-home'));

// call runs the checks script in dir. A QORY_HARNESS_HOME of env names the home of the session,
// as qory sets it, so the script starts from <home>/modules/core of that home, composed, and
// else from OUTSIDE, whose home has no inputs.json; plugin gives
// another plugin folder. capMs makes it a call in a run (verifyRun) with that cap of a shell
// call, or with null no cap. The call itself gets DECOY as QORY_HARNESS_HOME.
function call(dir, argv, { env: more = {}, minuteMs, cwd = dir, artifacts = ['.qory/artifacts'], capMs,
  callStart = Date.now(), proc, memoryEvents, plugin, everySkip, walled } = {}) {
  let out = '';
  let err = '';
  const first = watch();
  const env = capMs === undefined ? more
    : { ...verifyRun(dir, { steps: false, source: null, capMs }).env, ...more };
  const from = plugin || composed.pluginOf(env, OUTSIDE);
  // In a run, a verb that reads the build plan needs --inputs.
  const given = capMs === undefined || argv.includes('--inputs') ? [] : inputsOf(from);
  const status = main([...argv, ...given], {
    out: { write: (chunk) => { out += chunk; } },
    err: { write: (chunk) => { err += chunk; } },
    plugin: from,
    ...(walled ? { walled } : {}),
    artifacts,
    cwd,
    env: { ...ENV, ...env, QORY_HARNESS_HOME: DECOY },
    spawn: viaSh,
    minuteMs,
    // A folder in place of /proc, the process table that the supervisor reads.
    proc,
    // A file in place of /sys/fs/cgroup/memory.events, whose oom_kill the supervisor reads.
    memoryEvents,
    // The mark of a call from lock.
    everySkip,
    // The time from which the cap counts, in place of the start of the process.
    callStart,
    firstLine: first.firstLine,
  });
  first.check(status, err);
  return { status, out, err, lines: out.split('\n').filter(Boolean) };
}

// answered asserts that a verb that answers the session, such as scope of a step, freeze or
// check, exited 0 with findings: its last line, or the line of check on stderr, says so.
function answered(result) {
  assert.equal(result.status, 0, result.out);
  assert.match(`${result.lines.at(-1)}\n${result.err}`,
    /^(Checked .*[1-9]\d* (outside|findings?)\.|Froze nothing)|; [1-9]\d* findings?\.$/m,
    result.out + result.err);
}

// records returns the records of run and probe of dir, oldest first.
const records = (dir) => {
  const folder = path.join(dir, '.qory/artifacts/.reports/runs');
  return fs.readdirSync(folder).filter((name) => name.endsWith('.json')).sort()
    .map((name) => JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8')));
};
const lastRecord = (dir) => records(dir).pop();

// readLine returns the line of a red run on file, the copy of its Result file.
const readLine = (file) => `Read the test results in .reports/runs/${file}.`;

// ---- run ---------------------------------------------------------------------------------

test('run targeted: a run with zero tests is red', () => {
  const dir = checkout();
  const got = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'zero' } });
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Give run targeted the path of a test file, or fix the command.',
    '  It ran zero tests, and a run with zero tests is red.']);
  assert.match(got.lines.at(-2), /^The output and the record are in \.reports\/runs\/, as /);
  assert.match(got.lines.at(-1), /^Ran targeted on [0-9a-f]{12}: red, 0 tests\.$/);
  assert.equal(lastRecord(dir).state, 'red');
});

// ARGS is a test tool of a targeted row: `node tool/args.js <name> <argument>...` adds its
// arguments as one line to calls-<name>.log, and writes one test per argument that is no
// option to out/<name>.xml, or one test with no such argument. The test of a .js file fails
// when the file throws, and the test of each argument in FAKE_FLAKY, a list with commas, fails
// in the first call of <name>.
const ARGS = `
const fs = require('fs');
const path = require('path');
const [name, ...args] = process.argv.slice(2);
const log = 'calls-' + name + '.log';
const first = !fs.existsSync(log);
fs.appendFileSync(log, JSON.stringify(args) + '\\n');
const named = args.filter((one) => !one.startsWith('--'));
const cases = (named.length ? named : ['all']).map((one) => {
  let failed = first && (process.env.FAKE_FLAKY || '').split(',').includes(one);
  if (one.endsWith('.js')) {
    try { require(path.resolve(one)); } catch { failed = true; }
  }
  return '<testcase name="' + one + '" file="' + one + '">' + (failed ? '<failure message="x"/>' : '') + '</testcase>';
});
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/' + name + '.xml', '<testsuites><testsuite name="t">' + cases.join('') + '</testsuite></testsuites>');
process.exitCode = cases.some((one) => one.includes('<failure')) ? 1 : 0;
`;

// targetedRow returns a targeted row of the Commands table that runs ARGS as name.
const targetedRow = (name, tests, command = `node tool/args.js ${name}`, format = 'junit') =>
  `| targeted | \`${command}\` | \`${tests}\` | \`out/${name}.xml\` | ${format} | none | found: \`package.json:7\` |`;

// tools makes a checkout whose plan has the targeted rows of rows, with ARGS and the files
// of files in its one commit, and returns its folder.
function tools(rows, files = {}) {
  const dir = checkout(PLAN({ targeted: rows.join('\n') }));
  const all = { 'tool/args.js': ARGS, 'tests/b.test.js': '\n', 'e2e/a.spec.js': '\n',
    'e2e/b.spec.js': '\n', ...files };
  for (const [file, text] of Object.entries(all)) write(dir, file, text);
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'tools');
  return dir;
}

// calls returns the arguments of each call of the tool name in dir, oldest first.
const calls = (dir, name) => (fs.existsSync(path.join(dir, `calls-${name}.log`))
  ? fs.readFileSync(path.join(dir, `calls-${name}.log`), 'utf8').split('\n').filter(Boolean)
    .map((line) => JSON.parse(line)) : []);

const UNIT = targetedRow('unit', 'tests/**');
const NO_FILE = '| targeted | none | none | none | none | none | The tool runs no file. |';
const E2E = targetedRow('e2e', 'e2e/**', 'node tool/args.js e2e {path} --trace');

test('run targeted: the paths of two rows run each row once, and one red row makes the run red', () => {
  const dir = tools([UNIT, E2E], { 'e2e/bad.spec.js': "throw new Error('bad');\n" });
  const green = call(dir, ['run', 'targeted', 'e2e/a.spec.js', 'tests/a.test.js', 'e2e/b.spec.js']);
  assert.equal(green.status, 0, green.out);
  assert.match(green.lines.at(-1), /^Ran targeted on [0-9a-f]{12}: green, 3 tests\.$/);
  // Each row ran once with the paths that its Test files match, in the order of the table.
  assert.deepEqual(calls(dir, 'unit'), [['tests/a.test.js']]);
  assert.deepEqual(calls(dir, 'e2e'), [['e2e/a.spec.js', 'e2e/b.spec.js', '--trace']]);
  const record = lastRecord(dir);
  assert.equal(Object.hasOwn(record, 'command'), false);
  assert.deepEqual(record.groups, [
    { command: 'node tool/args.js unit tests/a.test.js', result_file: 'out/unit.xml',
      format: 'junit', exit: 0, state: 'green' },
    { command: 'node tool/args.js e2e e2e/a.spec.js e2e/b.spec.js --trace',
      result_file: 'out/e2e.xml', format: 'junit', exit: 0, state: 'green' }]);
  assert.deepEqual([record.state, record.counts, record.logs.length],
    ['green', { tests: 3, failed: 0, skipped: 0 }, 2]);
  // A red second row makes the run red, and the green first row still counts its test.
  const red = call(dir, ['run', 'targeted', 'tests/a.test.js', 'e2e/bad.spec.js']);
  assert.equal(red.status, 0, red.out);
  assert.deepEqual(red.lines.slice(0, 2), ['Fix the failed tests of one file, then run targeted again.',
    '  The tests of "e2e/bad.spec.js" failed again when run alone.']);
  assert.deepEqual(lastRecord(dir).groups.map((one) => [one.exit, one.state]),
    [[0, 'green'], [1, 'red']]);
  assert.deepEqual([lastRecord(dir).state, lastRecord(dir).exit, lastRecord(dir).counts],
    ['red', 1, { tests: 2, failed: 1, skipped: 0 }]);
});

test('run targeted: each row is judged by its Result format', () => {
  // The second row has a format with no reader, so its run is red, and the first is green.
  const dir = tools([UNIT, targetedRow('e2e', 'e2e/**', 'node tool/args.js e2e {path}',
    'xunit')]);
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js', 'e2e/a.spec.js']);
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), [NO_READER, '  The harness has no reader for "xunit".']);
  assert.deepEqual(lastRecord(dir).groups.map((one) => [one.format, one.state]),
    [['junit', 'green'], ['xunit', 'red']]);
  // One row of the paths keeps the record of a run of one row: its filled command.
  const one = call(dir, ['run', 'targeted', 'e2e/a.spec.js']);
  assert.equal(one.status, 1, one.out);
  assert.equal(lastRecord(dir).command, 'node tool/args.js e2e e2e/a.spec.js');
  assert.equal(Object.hasOwn(lastRecord(dir), 'groups'), false);
});

test('run targeted: with no path, each targeted row runs once with no path', () => {
  const dir = tools([UNIT, NO_FILE, E2E]);
  const got = call(dir, ['run', 'targeted']);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual([calls(dir, 'unit'), calls(dir, 'e2e')], [[[]], [['--trace']]]);
  assert.deepEqual(lastRecord(dir).groups.map((one) => one.command),
    ['node tool/args.js unit', 'node tool/args.js e2e --trace']);
});

// Catches: a run of one test tool that also runs a slow suite that nobody asked for, and a
// record of one row that reads as a run of every row.
test('run targeted --row: only that targeted row runs, as with no path', () => {
  const dir = tools([UNIT, NO_FILE, E2E], { 'e2e/bad.spec.js': "throw new Error('bad');\n" });
  const got = call(dir, ['run', 'targeted', '--row', '3']);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /^Ran targeted row 3 on [0-9a-f]{12}: green, 1 test\.$/);
  assert.deepEqual([calls(dir, 'unit'), calls(dir, 'e2e')], [[], [['--trace']]]);
  assert.equal(got.lines.at(-3), 'Row 3: "node tool/args.js e2e {path} --trace"');
  const one = lastRecord(dir);
  assert.deepEqual([one.row, one.command, one.paths, Object.hasOwn(one, 'groups')],
    [3, 'node tool/args.js e2e --trace', [], false]);
  assert.equal(call(dir, ['run', 'targeted', '--row', '1']).status, 0);
  assert.deepEqual([calls(dir, 'unit'), calls(dir, 'e2e').length], [[[]], 1]);
  // A row with no command runs no test, which is red.
  const none = call(dir, ['run', 'targeted', '--row', '2']);
  assert.equal(none.status, 1, none.out);
  assert.match(none.lines.at(-1), /^Ran no targeted command on /);
  // A run of every row has no row in its record, and prints none.
  const all = call(dir, ['run', 'targeted']);
  assert.equal(all.status, 0, all.out);
  assert.doesNotMatch(all.out, /^Row /m);
  assert.deepEqual([Object.hasOwn(lastRecord(dir), 'row'), lastRecord(dir).groups.length],
    [false, 2]);
});

test('run targeted --row: the line of the row shows no secret and cuts a long command', () => {
  const secret = 'hunter2hunter2hunter2';
  const unit = (flag) => targetedRow('unit', 'tests/**', `node tool/args.js unit --${flag}`);
  const dir = tools([unit(`key=${secret}`), unit('long'.repeat(30))]);
  // The line of the run of each row, and the same line when the table lacks the number.
  const line = (row, at = 0) => {
    const got = call(dir, ['run', 'targeted', '--row', row], { env: { API_TOKEN: secret } });
    assert.ok(!got.out.includes(secret), got.out);
    return got.lines.filter((one) => /^ *Row /.test(one)).at(at).trim();
  };
  assert.match(line('1'), /^Row 1: "/);
  assert.equal(line('1'), line('3'));
  assert.match(line('2'), /^Row 2: "node tool\/args\.js unit --long/);
  assert.ok(line('2').length < 100);
  assert.equal(line('2'), line('3', 1));
});

test('run targeted --row: a wrong number, a path and another kind are refused, and no row runs', () => {
  const dir = tools([UNIT, E2E]);
  const lacks = call(dir, ['run', 'targeted', '--row', '3']);
  assert.equal(lacks.status, 3, lacks.out);
  assert.deepEqual(lacks.lines.slice(0, 3), ['Give --row a number from 1 to 2: ## Commands has 2 targeted rows.',
    '  Row 1: "node tool/args.js unit"', '  Row 2: "node tool/args.js e2e {path} --trace"']);
  const single = call(tools([UNIT]), ['run', 'targeted', '--row', '2']);
  assert.equal(single.status, 3, single.out);
  assert.equal(single.lines[0], 'Give --row 1: ## Commands has 1 targeted row.');
  const once = 'Give --row once, with the number of a targeted row, from 1.';
  for (const [argv, line] of [
    ...[['0'], ['-1'], ['1.5'], ['x'], ['01'], [], ['1', '--row', '2']].map((words) =>
      [['targeted', '--row', ...words], once]),
    [['targeted', '--row', '1', 'tests/a.test.js'], 'Give run targeted paths or --row <n>, not both.'],
    [['lint', '--row', '1'], 'Give --row only to run targeted.'],
    [['locked', '--row', '1'], 'Give --row only to run targeted.']]) {
    const got = call(dir, ['run', ...argv]);
    assert.equal(got.status, 2, argv.join(' '));
    assert.equal(got.err.split('\n')[0], line, argv.join(' '));
  }
  assert.deepEqual([calls(dir, 'unit'), calls(dir, 'e2e')], [[], []]);
});

test('run targeted: with no path, {folder} is the top of the checkout and the word with {path} goes', () => {
  const go = targetedRow('go', '**/*_test.go', 'node tool/args.js go ./{folder}/...');
  const dir = tools([go, E2E]);
  const got = call(dir, ['run', 'targeted']);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual([calls(dir, 'go'), calls(dir, 'e2e')], [[['./...']], [['--trace']]]);
  assert.deepEqual(lastRecord(dir).groups.map((one) => one.command),
    ['node tool/args.js go ./...', 'node tool/args.js e2e --trace']);
});

test('run targeted: a path of no row, and of two rows, exits 3 and runs no row', () => {
  const dir = tools([UNIT, E2E, targetedRow('all', 'e2e/a.*')]);
  const none = call(dir, ['run', 'targeted', 'tests/a.test.js', 'src/a.js']);
  assert.equal(none.status, 3, none.out);
  assert.deepEqual(none.lines.slice(0, 2), ['Give run targeted paths that the Test files of a ' +
    'targeted row match.', '  src/a.js matches no targeted row of build-plan version 1.']);
  const two = call(dir, ['run', 'targeted', 'e2e/a.spec.js']);
  assert.equal(two.status, 3, two.out);
  assert.deepEqual(two.lines.slice(0, 2), ['Change the Test files of the targeted rows in the ' +
    'build plan so that one matches each path.', '  e2e/a.spec.js matches rows 2 and 3.']);
  assert.deepEqual([calls(dir, 'unit'), calls(dir, 'e2e'), calls(dir, 'all')], [[], [], []]);
});

test('run targeted: two files of one folder fill {folder} once, and the word repeats per folder', () => {
  const go = targetedRow('go', '**/*_test.go', 'node tool/args.js go ./{folder}/...');
  const dir = tools([UNIT, go], { 'pkg/a/a_test.go': '\n', 'pkg/a/b_test.go': '\n',
    'pkg/b/c_test.go': '\n' });
  const one = call(dir, ['run', 'targeted', 'pkg/a/a_test.go', 'pkg/a/b_test.go']);
  assert.equal(one.status, 0, one.out);
  assert.deepEqual(calls(dir, 'go'), [['./pkg/a/...']]);
  assert.equal(lastRecord(dir).command, 'node tool/args.js go ./pkg/a/...');
  const two = call(dir, ['run', 'targeted', 'pkg/a/a_test.go', 'pkg/b/c_test.go', 'pkg/a/b_test.go']);
  assert.equal(two.status, 0, two.out);
  assert.deepEqual(calls(dir, 'go')[1], ['./pkg/a/...', './pkg/b/...']);
});

test('run targeted: a failed file of the second row runs again with the command of that row', () => {
  const dir = tools([UNIT, E2E]);
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js', 'e2e/a.spec.js', 'e2e/b.spec.js'],
    { env: { FAKE_FLAKY: 'e2e/a.spec.js' } });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Make one file pass when run with the other tests.',
    '  "e2e/a.spec.js" passed only when run alone.']);
  // The file ran alone with the command of its row, and the first row did not run again.
  assert.deepEqual(calls(dir, 'e2e'), [['e2e/a.spec.js', 'e2e/b.spec.js', '--trace'],
    ['e2e/a.spec.js', '--trace']]);
  assert.deepEqual(calls(dir, 'unit'), [['tests/a.test.js']]);
  const record = lastRecord(dir);
  assert.deepEqual(record.reruns, [{ file: 'e2e/a.spec.js', state: 'green' }]);
  assert.deepEqual([record.groups.map((one) => one.state), record.logs.length],
    [['green', 'green'], 3]);
});

test('run targeted: a file and a test that pass only alone are files or tests in the lines', () => {
  const rerun = targetedRow('e2e', 'e2e/**')
    .replace('| none |', '| `node tool/args.js e2e {name}` |');
  const dir = tools([UNIT, rerun]);
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js', 'e2e/a.spec.js'],
    { env: { FAKE_FLAKY: 'tests/a.test.js,e2e/a.spec.js' } });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(lastRecord(dir).reruns, [{ file: 'tests/a.test.js', state: 'green' },
    { test: 'e2e/a.spec.js', state: 'green' }]);
  assert.deepEqual(got.lines.slice(0, 2), ['Make 2 files or tests pass when run with the other ' +
    'tests.', '  "tests/a.test.js", "e2e/a.spec.js" passed only when run alone.']);
  assert.match(got.lines.at(-1), /: green, 2 tests, 2 files or tests green only alone\.$/);
});

// FOLDER is a test tool of a targeted row with {folder}: `node tool/folder.js <name>
// ./<folder>/...` adds its arguments as one line to calls-<name>.log, and writes one test per
// file of each folder to out/<name>.xml. The test of the file in FAKE_FLAKY fails in the first
// call of <name>. An argument that is no folder ends the tool with an error before it writes.
const FOLDER = `
const fs = require('fs');
const path = require('path');
const [name, ...args] = process.argv.slice(2);
const log = 'calls-' + name + '.log';
const first = !fs.existsSync(log);
fs.appendFileSync(log, JSON.stringify(args) + '\\n');
const files = args.flatMap((one) => {
  const folder = one.slice(0, -'/...'.length);
  return fs.readdirSync(folder).map((file) => path.join(folder, file));
});
const cases = files.map((one) => '<testcase name="' + one + '" file="' + one + '">' + (first && one === process.env.FAKE_FLAKY ? '<failure message="x"/>' : '') + '</testcase>');
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/' + name + '.xml', '<testsuites><testsuite name="t">' + cases.join('') + '</testsuite></testsuites>');
process.exitCode = cases.some((one) => one.includes('<failure')) ? 1 : 0;
`;

test('run targeted: a failed file of a {folder} row runs again with the folder of that file', () => {
  const go = targetedRow('go', '**/*_test.go', 'node tool/folder.js go ./{folder}/...');
  const dir = tools([UNIT, go], { 'tool/folder.js': FOLDER, 'pkg/a/a_test.go': '\n',
    'pkg/a/b_test.go': '\n' });
  const got = call(dir, ['run', 'targeted', 'pkg/a/a_test.go'],
    { env: { FAKE_FLAKY: 'pkg/a/a_test.go' } });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Make one file pass when run with the other tests.',
    '  "pkg/a/a_test.go" passed only when run alone.']);
  // The rerun fills {folder} with the folder of the failed file, not with the file.
  assert.deepEqual(calls(dir, 'go'), [['./pkg/a/...'], ['./pkg/a/...']]);
  assert.deepEqual(lastRecord(dir).reruns, [{ file: 'pkg/a/a_test.go', state: 'green' }]);
});

test('run targeted: a red first row does not stop the second row', () => {
  const dir = tools([UNIT, E2E], { 'tests/bad.test.js': "throw new Error('bad');\n" });
  const got = call(dir, ['run', 'targeted', 'tests/bad.test.js', 'e2e/a.spec.js']);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Fix the failed tests of one file, then run targeted again.',
    '  The tests of "tests/bad.test.js" failed again when run alone.']);
  assert.deepEqual(calls(dir, 'e2e'), [['e2e/a.spec.js', '--trace']]);
  const record = lastRecord(dir);
  assert.deepEqual(record.groups.map((one) => [one.exit, one.state]), [[1, 'red'], [0, 'green']]);
  assert.deepEqual([record.state, record.counts], ['red', { tests: 2, failed: 1, skipped: 0 }]);
});

test('run targeted: each row has the whole limit, so a slow row takes no time from the next', () => {
  // A minute lasts 700 ms here, so the limit of 5 minutes lasts 3500 ms. Each test file waits
  // 2100 ms: both rows together take more than the limit, and each row alone less.
  const wait = 'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2100);\n';
  const dir = tools([UNIT, E2E], { 'tests/slow.test.js': wait, 'e2e/slow.spec.js': wait });
  const got = call(dir, ['run', 'targeted', 'tests/slow.test.js', 'e2e/slow.spec.js'],
    { minuteMs: 700 });
  assert.equal(got.status, 0, got.out);
  const record = lastRecord(dir);
  assert.deepEqual(record.groups.map((one) => one.state), ['green', 'green']);
  assert.equal(record.timed_out, false);
  // A row that runs past the limit is still red.
  const slow = 'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4200);\n';
  write(dir, 'e2e/slower.spec.js', slow);
  const red = call(dir, ['run', 'targeted', 'tests/slow.test.js', 'e2e/slower.spec.js'],
    { minuteMs: 700 });
  assert.equal(red.status, 1, red.out);
  assert.equal(red.lines[0], 'Give run targeted fewer files, or raise ' +
    'command_limits_minutes.targeted_checks in qory.yaml.');
  assert.deepEqual(lastRecord(dir).groups.map((one) => one.state), ['green', 'red']);
});

test('run targeted: a path with [ ], ( ), a space or a \' reaches the tool as it is', () => {
  // Unquoted, the shell would expand tests/[locale]/a.test.js to the decoy tests/l/a.test.js,
  // which throws, and would stop on ( or '.
  const odd = ['tests/[locale]/a.test.js', 'tests/(shop)/cart.test.js', 'tests/my cart.test.js',
    "tests/it's.test.js"];
  const dir = tools([UNIT], { ...Object.fromEntries(odd.map((one) => [one, '\n'])),
    'tests/l/a.test.js': "throw new Error('decoy');\n" });
  const got = call(dir, ['run', 'targeted', ...odd]);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /: green, 4 tests\.$/);
  assert.deepEqual(calls(dir, 'unit'), [odd]);
  assert.equal(lastRecord(dir).command, "node tool/args.js unit 'tests/[locale]/a.test.js' " +
    "'tests/(shop)/cart.test.js' 'tests/my cart.test.js' 'tests/it'\\''s.test.js'");
  // A failed test of such a file runs again alone, in a checkout whose tool has not run.
  const again = tools([UNIT], { [odd[0]]: '\n', [odd[1]]: '\n' });
  const flaky = call(again, ['run', 'targeted', odd[0], odd[1]], { env: { FAKE_FLAKY: odd[0] } });
  assert.equal(flaky.status, 0, flaky.out);
  assert.deepEqual(calls(again, 'unit'), [[odd[0], odd[1]], [odd[0]]]);
  assert.deepEqual(lastRecord(again).reruns, [{ file: odd[0], state: 'green' }]);
  // A first - stays refused: the tool would read the path as an option.
  const dash = call(dir, ['run', 'targeted', '-x.test.js']);
  assert.equal(dash.status, 2, dash.out);
  assert.equal(`${dash.out}${dash.err}`.split('\n').slice(0, 2).join('\n'), 'Give run targeted ' +
    'relative paths with no part . or .. and no - first.\n  "-x.test.js" is not such a path.');
});

test('run targeted: with no placeholder, the paths go at the end of the command', () => {
  const dir = tools([UNIT, E2E]);
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js', 'tests/b.test.js']);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(calls(dir, 'unit'), [['tests/a.test.js', 'tests/b.test.js']]);
  assert.equal(lastRecord(dir).command, 'node tool/args.js unit tests/a.test.js tests/b.test.js');
  assert.deepEqual(lastRecord(dir).paths, ['tests/a.test.js', 'tests/b.test.js']);
});

test('probe: the check runs with the command of the targeted row of its path', () => {
  // The first row has a tool that does not exist, so a probe that ran it would prove nothing.
  const dir = tools([targetedRow('unit', 'tests/**', 'node tool/none.js'), E2E], {
    'e2e/a.spec.js': "if (require('../src/a.js').add(1, 2) !== 3) throw new Error('add');\n",
    '.qory/artifacts/.reports/caught.patch': PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'),
  });
  const caught = call(dir, ['probe', '.qory/artifacts/.reports/caught.patch', 'targeted', 'e2e/a.spec.js']);
  assert.equal(caught.status, 0, caught.out);
  assert.match(caught.lines.at(-1), /^The tests catch the planted fault: "e2e\/a\.spec\.js" turns red with the patch on [0-9a-f]{12}\./);
  assert.deepEqual([lastRecord(dir).before, lastRecord(dir).after, lastRecord(dir).state], ['green', 'red', 'caught']);
  // A check that no targeted row matches exits 3, before any run, with the words of probe.
  const none = call(dir, ['probe', '.qory/artifacts/.reports/caught.patch', 'targeted', 'src/a.js']);
  assert.equal(none.status, 3, none.out);
  assert.deepEqual(none.lines.slice(0, 2), ['Probe a check whose path matches the Test files of a ' +
    'targeted row.', '  The check src/a.js matches no targeted row of build-plan version 1.']);
});

test('probe: a check that two targeted rows match exits 3, and no row runs', () => {
  const dir = tools([UNIT, E2E, targetedRow('all', 'e2e/a.*')], {
    '.qory/artifacts/.reports/p.patch': PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'),
  });
  const two = call(dir, ['probe', '.qory/artifacts/.reports/p.patch', 'targeted', 'e2e/a.spec.js']);
  assert.equal(two.status, 3, two.out);
  assert.deepEqual(two.lines.slice(0, 2), ['Change the Test files of the targeted rows in the ' +
    'build plan so that one matches the check.', '  The check e2e/a.spec.js matches rows 2 and 3.']);
  assert.deepEqual([calls(dir, 'unit'), calls(dir, 'e2e'), calls(dir, 'all')], [[], [], []]);
});

// FOLDER_TOOL is a test tool that runs each .js file of the folder of its second argument and
// writes out/<first argument>.xml, each testcase with the attribute file unless its third
// argument is nofile, and exits 1 when a test failed.
const FOLDER_TOOL = `
const fs = require('fs');
const path = require('path');
const [name, folder, mode] = process.argv.slice(2);
const files = fs.readdirSync(folder).filter((one) => one.endsWith('.js'))
  .map((one) => path.posix.join(folder, one));
const cases = files.map((file) => {
  let failed = false;
  try { require(path.resolve(file)); } catch { failed = true; }
  return '<testcase name="' + file + '"' + (mode === 'nofile' ? '' : ' file="' + file + '"') +
    '>' + (failed ? '<failure message="x"/>' : '') + '</testcase>';
});
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/' + name + '.xml', '<testsuites><testsuite name="t">' + cases.join('') +
  '</testsuite></testsuites>');
process.exitCode = cases.some((one) => one.includes('<failure')) ? 1 : 0;
`;

// ADD_TEST fails when add of src/a.js does not add.
const ADD_TEST = "if (require('../src/a.js').add(1, 2) !== 3) throw new Error('add');\n";

// folderProbe returns the result of a probe of check with a patch that breaks add of
// src/a.js, in a checkout whose one
// targeted row runs FOLDER_TOOL on the folder of the check, with the files of files, and with
// nofile as the third argument of FOLDER_TOOL when nofile is set.
function folderProbe(check, files, nofile = false) {
  const command = `node tool/folder.js dir {folder}${nofile ? ' nofile' : ''}`;
  const dir = tools([targetedRow('dir', 'checks/**', command)], { 'tool/folder.js': FOLDER_TOOL,
    '.qory/artifacts/.reports/p.patch': PATCH('exports.add = (a, b) => a + b;',
      'exports.add = (a, b) => a - b;'), ...files });
  return { dir, got: call(dir, ['probe', '.qory/artifacts/.reports/p.patch', 'targeted', check]) };
}

test('probe: under a {folder} row only a failed test of the check\'s file catches the fault',
  () => {
  // Catches: a probe of a {folder} row judged by its exit status or by the other tests of the
  // folder. The other test fails with and without the patch, and the check catches the fault.
  const caught = folderProbe('checks/a.test.js', { 'checks/a.test.js': ADD_TEST,
    'checks/other.test.js': "throw new Error('always');\n" });
  assert.equal(caught.got.status, 0, caught.got.out);
  assert.deepEqual(['before', 'after', 'state'].map((key) => lastRecord(caught.dir)[key]),
    ['green', 'red', 'caught']);
  // The other test of the folder catches the fault, and the check, which tests nothing of
  // it, stays green: the fault is missed, though the run exits 1.
  const missed = folderProbe('checks/a.test.js', { 'checks/a.test.js': '\n',
    'checks/b.test.js': ADD_TEST });
  assert.equal(missed.got.status, 0, missed.got.out);
  assert.equal(lastRecord(missed.dir).state, 'missed');
  // A result file with no file of its tests proves nothing, before any patch.
  const unnamed = folderProbe('checks/a.test.js', { 'checks/a.test.js': ADD_TEST }, true);
  assert.equal(unnamed.got.status, 4, unnamed.got.out);
  assert.deepEqual(unnamed.got.lines.slice(0, 2), ['Make the test tool write the file of each ' +
    'test into the result file, then probe again.', '  The result file has no file path for ' +
    'its tests, so the probe cannot tell the tests of the check from the other tests of its ' +
    'folder.']);
  assert.equal(lastRecord(unnamed.dir).state, 'no proof');
  // A check that the run of its folder does not run proves nothing.
  const none = folderProbe('checks/c.check.ts', { 'checks/c.check.ts': '\n',
    'checks/a.test.js': ADD_TEST });
  assert.equal(none.got.status, 4, none.got.out);
  assert.deepEqual(none.got.lines.slice(0, 2), ['Make the run of the folder of ' +
    '"checks/c.check.ts" run its tests, then probe again.', '  The result file has no test of ' +
    '"checks/c.check.ts", so the probe proves nothing.']);
  assert.equal(lastRecord(none.dir).state, 'no proof');
});

test('probe: under a {folder} row a red run with no failed test of the check proves nothing',
  () => {
  // Catches: a probe of a {folder} row whose run with the patch is red with no failed test of
  // the check's file, here with no Result file, judged as caught.
  const got = folderProbe('checks/a.test.js', { 'checks/a.test.js':
    "if (require('../src/a.js').add(1, 2) !== 3) process.exit(1);\n" });
  assert.equal(got.got.status, 4, got.got.out);
  assert.deepEqual(got.got.lines.slice(0, 2), ['Plant a fault that a test of ' +
    '"checks/a.test.js" fails on, then probe again.', '  With the patch no test of ' +
    '"checks/a.test.js" failed, so the probe proves nothing.']);
  assert.deepEqual(['before', 'after', 'state'].map((key) => lastRecord(got.dir)[key]),
    ['green', 'red', 'no proof']);
});

test('run targeted: in a run that a person starts, it reads the inputs.json of the home', () => {
  // Catches: a person's run, for which qory writes inputs.json in the harness home with
  // qory.start_artifacts "", no destinations and no records, read as a dispatched run.
  const dir = checkout();
  const home = fs.mkdtempSync(path.join(tmp, 'person-'));
  const plugin = composed.runHome(home);
  const inputs = path.join(home, 'inputs.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(inputs, 'utf8')), { qory: { run_id: 'run_1',
    harness_extensions: {}, start_commits: [], start_artifacts: '' } });
  const got = call(dir, ['run', 'targeted', '--inputs', inputs, 'tests/a.test.js'],
    { plugin, env: { QORY_RUN_ID: 'run_1' } });
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /^Ran targeted on [0-9a-f]{12}: green, 1 test\.$/);
  assert.equal(lastRecord(dir).state, 'green');
});

test('run targeted: the first check of a session runs qory.fetch, and the next one not', () => {
  // Catches: a session whose tests run without the binaries of a tool, such as its browsers,
  // that the setup of the run fetched to another HOME, and a fetch before every check.
  const dir = checkout();
  const home = fs.mkdtempSync(path.join(tmp, 'fetch-'));
  const plugin = composed.runHome(home);
  const inputs = path.join(home, 'inputs.json');
  const fetched = path.join(home, 'fetched.txt');
  const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  const tool = (code) => `${process.execPath} -e ${JSON.stringify(code)}`;
  data.qory.fetch = [tool(`require('fs').appendFileSync(${JSON.stringify(fetched)}, ` +
    "process.cwd() + '\\n')")];
  fs.writeFileSync(inputs, JSON.stringify(data));
  const env = { QORY_RUN_ID: 'run_1', HOME: fs.mkdtempSync(path.join(tmp, 'home-')) };
  const run = (at = dir) => call(at, ['run', 'targeted', '--inputs', inputs, 'tests/a.test.js'],
    { plugin, env });
  const first = run();
  assert.equal(first.status, 0, first.out);
  assert.equal(fs.readFileSync(fetched, 'utf8'), `${fs.realpathSync(dir)}\n`);
  const fetch = records(dir).find((one) => one.verb === 'fetch');
  assert.deepEqual([fetch.before, fetch.state, fetch.fetch.length],
    ['run targeted', 'green', 1]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(env.HOME, '.cache', 'qory',
    'fetched.json'), 'utf8')).state, 'green');
  // The marker is in HOME: another checkout with the same HOME fetches nothing.
  const second = run(checkout());
  assert.equal(second.status, 0, second.out);
  assert.equal(fs.readFileSync(fetched, 'utf8'), `${fs.realpathSync(dir)}\n`);
  // A failed fetch, in a new HOME, exits 3 with the report first, and runs no check.
  const other = checkout();
  data.qory.fetch = [tool('process.exit(4)')];
  fs.writeFileSync(inputs, JSON.stringify(data));
  env.HOME = fs.mkdtempSync(path.join(tmp, 'home-'));
  const failed = run(other);
  assert.equal(failed.status, 3, failed.out);
  assert.equal(failed.lines[0], 'Report to a member that a fetch failed before run targeted.');
  assert.match(failed.lines[1], /^ {2}It exited 4\. Its output is in \.reports\/runs\/\S+\.log\. /);
  assert.deepEqual(records(other).map((one) => [one.verb, one.state]), [['fetch', 'red']]);
});

test('run targeted: a member session has its own marks of the install and the fetch', () => {
  // Catches: marks in the HOME of a member, which stays, so that no later session installs; and
  // a machine that takes the marks of a member from an inputs.json that its agent wrote.
  const dir = checkout();
  const home = fs.mkdtempSync(path.join(tmp, 'member-'));
  const order = path.join(home, 'order.txt');
  const note = (word) => `${process.execPath} -e ${JSON.stringify("require('fs')" +
    `.appendFileSync(${JSON.stringify(order)}, '${word} ')`)}`;
  const plugin = composed.runHome(home);
  const inputs = path.join(home, 'inputs.json');
  const { qory } = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  const env = { HOME: fs.mkdtempSync(path.join(tmp, 'home-')) };
  const run = (session, walled) => {
    fs.writeFileSync(inputs, JSON.stringify({ qory: { ...qory, session,
      install: note('install'), fetch: [note('fetch')] } }));
    const got = call(dir, ['run', 'targeted', '--inputs', inputs, 'tests/a.test.js'],
      { plugin, env, walled: () => walled });
    assert.equal(got.status, 0, got.out);
    return fs.readFileSync(order, 'utf8');
  };
  const cache = path.join(env.HOME, '.cache', 'qory');
  assert.equal(run(1, false), 'install fetch ');
  assert.equal(run(1, false), 'install fetch ');
  assert.equal(run(2, false), 'install fetch install fetch ');
  assert.deepEqual(fs.readdirSync(path.join(dir, '.qory', 'runs', 'run_1')).sort(),
    ['fetched-1.json', 'fetched-2.json', 'installed-1.json', 'installed-2.json']);
  assert.equal(fs.existsSync(cache), false);
  assert.equal(run(2, true), 'install fetch install fetch install fetch ');
  assert.deepEqual(fs.readdirSync(cache).sort(), ['fetched.json', 'installed.json']);
});

test('run targeted: the first check of a session runs qory.install, then qory.fetch', () => {
  // Catches: a session whose tests run without the packages that the install command of
  // qory.yaml installs, which the setup of the run installed in another container; an install
  // after the fetch, which may need its packages, or before every check; and an install for
  // an empty qory.install, as qory writes it for a qory.yaml with no install command, or an
  // absent one, as an older qory writes it.
  const dir = checkout();
  const home = fs.mkdtempSync(path.join(tmp, 'install-'));
  const plugin = composed.runHome(home);
  const inputs = path.join(home, 'inputs.json');
  const order = path.join(home, 'order.txt');
  const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  const tool = (code) => `${process.execPath} -e ${JSON.stringify(code)}`;
  const note = (word) => tool(`require('fs').appendFileSync(${JSON.stringify(order)}, ` +
    `${JSON.stringify(`${word} `)} + process.cwd() + '\\n')`);
  const set = (qory) => fs.writeFileSync(inputs, JSON.stringify({ ...data,
    qory: { ...data.qory, ...qory } }));
  // The check notes its run too, so the order shows the install and the fetch before it.
  write(dir, 'tests/a.test.js', "require('fs').appendFileSync(process.env.ORDER, 'check\\n');\n");
  const env = { QORY_RUN_ID: 'run_1', ORDER: order };
  const run = (at = dir) => call(at, ['run', 'targeted', '--inputs', inputs, 'tests/a.test.js'],
    { plugin, env });
  const top = fs.realpathSync(dir);
  set({ install: note('install'), fetch: [note('fetch')] });
  env.HOME = fs.mkdtempSync(path.join(tmp, 'home-'));
  const first = run();
  assert.equal(first.status, 0, first.out);
  assert.equal(fs.readFileSync(order, 'utf8'), `install ${top}\nfetch ${top}\ncheck\n`);
  const install = records(dir).find((one) => one.verb === 'install');
  assert.deepEqual([install.before, install.state, install.install.map((one) => one.exit)],
    ['run targeted', 'green', [0]]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(env.HOME, '.cache', 'qory',
    'installed.json'), 'utf8')).state, 'green');
  // The next check of the session runs neither.
  assert.equal(run().status, 0);
  assert.equal(fs.readFileSync(order, 'utf8'), `install ${top}\nfetch ${top}\ncheck\ncheck\n`);
  // With no qory.fetch the install still runs; an empty or absent qory.install runs nothing.
  for (const [qory, notes] of [[{ install: note('install') }, `install ${top}\ncheck\n`],
    [{ install: '' }, 'check\n'], [{}, 'check\n']]) {
    set(qory);
    fs.rmSync(order, { force: true });
    env.HOME = fs.mkdtempSync(path.join(tmp, 'home-'));
    const ran = run();
    assert.equal(ran.status, 0, ran.out);
    assert.equal(fs.readFileSync(order, 'utf8'), notes);
    assert.equal(fs.existsSync(path.join(env.HOME, '.cache', 'qory', 'installed.json')),
      'install' in qory && qory.install !== '');
  }
  // A failed install exits 3 with the report first, and runs no fetch and no check. The call
  // again runs the fetch and the check, and no install.
  const other = checkout();
  write(other, 'tests/a.test.js',
    "require('fs').appendFileSync(process.env.ORDER, 'check\\n');\n");
  set({ install: tool('process.exit(4)'), fetch: [note('fetch')] });
  fs.rmSync(order, { force: true });
  env.HOME = fs.mkdtempSync(path.join(tmp, 'home-'));
  const failed = run(other);
  assert.equal(failed.status, 3, failed.out);
  assert.equal(failed.lines[0], 'Report to a member that the install command of qory.yaml ' +
    'failed, so no check ran.');
  assert.match(failed.lines[1], /^ {2}It exited 4\. Its output is in \.reports\/runs\/\S+\.log\.$/);
  assert.equal(fs.existsSync(order), false);
  assert.deepEqual(records(other).map((one) => [one.verb, one.state]), [['install', 'red']]);
  const again = run(other);
  assert.equal(again.status, 0, again.out);
  assert.equal(fs.readFileSync(order, 'utf8'), `fetch ${fs.realpathSync(other)}\ncheck\n`);
  assert.deepEqual(records(other).filter((one) => one.verb !== 'run')
    .map((one) => [one.verb, one.state]), [['install', 'red'], ['fetch', 'green']]);
  // A qory.install that is no string stops the call before any command runs.
  set({ install: ['npm ci'] });
  env.HOME = fs.mkdtempSync(path.join(tmp, 'home-'));
  const broken = run(other);
  assert.equal(broken.status, 3, broken.out);
  assert.deepEqual(broken.lines.slice(0, 2), ['Give --inputs the inputs.json that qory wrote ' +
    'for the run.', '  qory.install in inputs.json is a list, not a string, so the install ' +
    'command is unknown.']);
});

test('run lint: the first check of a session runs qory.install, and no qory.fetch', () => {
  // Catches: a lint, types or build command that needs the packages of the install, such as
  // a linter that the install installs, run first in a session without them.
  const dir = checkout();
  const home = fs.mkdtempSync(path.join(tmp, 'install-lint-'));
  const plugin = composed.runHome(home);
  const inputs = path.join(home, 'inputs.json');
  const order = path.join(home, 'order.txt');
  const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  const note = (word) => `${process.execPath} -e ${JSON.stringify(`require('fs')` +
    `.appendFileSync(${JSON.stringify(order)}, ${JSON.stringify(`${word}\n`)})`)}`;
  fs.writeFileSync(inputs, JSON.stringify({ ...data, qory: { ...data.qory, commands: LINT,
    install: note('install'), fetch: [note('fetch')] } }));
  const env = { QORY_RUN_ID: 'run_1', HOME: fs.mkdtempSync(path.join(tmp, 'home-')) };
  const lint = call(dir, ['run', 'lint', '--inputs', inputs], { plugin, env });
  assert.equal(lint.status, 0, lint.out);
  assert.equal(fs.readFileSync(order, 'utf8'), 'install\n');
  // The record of lint has an earlier id than that of the install, which runs inside the call.
  assert.deepEqual(records(dir).map((one) => [one.verb, one.kind, one.state]).sort(),
    [['install', undefined, 'green'], ['run', 'lint', 'green']]);
  // The first check that runs the tests fetches, and installs no more.
  const targeted = call(dir, ['run', 'targeted', '--inputs', inputs, 'tests/a.test.js'],
    { plugin, env });
  assert.equal(targeted.status, 0, targeted.out);
  assert.equal(fs.readFileSync(order, 'utf8'), 'install\nfetch\n');
});

test('run targeted: green with one test, and a record of the commit, limit and counts', () => {
  const dir = checkout();
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js']);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /^Ran targeted on [0-9a-f]{12}: green, 1 test\.$/);
  assert.equal(got.lines.at(-2), `The output and the record are in .reports/runs/, as ${lastRecord(dir).id}.`);
  const record = lastRecord(dir);
  assert.deepEqual([record.state, record.limit_minutes, record.limit_source, record.counts],
    ['green', 5, 'no harness report', { tests: 1, failed: 0, skipped: 0 }]);
  assert.equal(record.commit, sh(dir, 'rev-parse', 'HEAD'));
  assert.deepEqual(record.paths, ['tests/a.test.js']);
});

// vitest skips each test of a file whose beforeAll threw, and writes the failure as one more
// testcase of that file: the skips did not run because of the failure.
test('run targeted: the skips of a file whose setup failed ask to fix the failure', () => {
  const dir = checkout();
  const hook = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'hook' } });
  assert.equal(hook.status, 0, hook.out);
  assert.deepEqual(hook.lines.slice(0, 2), ['Fix the failure in tests/a.test.js, then run ' +
    'targeted again.', '  Its 2 skipped tests did not run after a failure in the file: setup ' +
    'broke.']);
  assert.ok(!/Remove the skip|each failed test/.test(hook.out), hook.out);
  assert.deepEqual(lastRecord(dir).counts, { tests: 3, failed: 1, skipped: 2 });
  // A message with the value of a secret variable shows no cause.
  const secret = '/wJalrXUtnFEMIK7MDENG';
  const masked = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'hook',
    FAKE_MESSAGE: `login as ${secret} failed`, AWS_SECRET_ACCESS_KEY: secret } });
  assert.equal(masked.status, 0, masked.out);
  assert.equal(masked.lines[1], '  Its 2 skipped tests did not run after a failure in the file.');
  assert.ok(!masked.out.includes(secret), masked.out);
  assert.ok(!JSON.stringify(lastRecord(dir)).includes(secret));
});

test('run targeted: a skipped test, a failed test and a missing result file are red', () => {
  const dir = checkout();
  const skip = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'skip' } });
  assert.equal(skip.status, 1);
  assert.deepEqual(skip.lines.slice(0, 2), ['Remove the skip from the skipped test, or end the step as ' +
    'failed.', '  A skipped test is red.']);
  write(dir, 'src/a.js', 'exports.add = (a, b) => a - b;\n');
  const fail = call(dir, ['run', 'targeted']);
  assert.equal(fail.status, 0);
  assert.deepEqual(fail.lines.slice(0, 2), ['Fix the failed tests of one file, then run targeted again.',
    '  The tests of "tests/a.test.js" failed again when run alone.']);
  assert.deepEqual(lastRecord(dir).reruns, [{ file: 'tests/a.test.js', state: 'red' }]);
  const none = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'nowrite' } });
  assert.equal(none.status, 1);
  assert.deepEqual(none.lines.slice(0, 2), ['Make the targeted command write its results to its Result ' +
    'file, as the build plan states.',
  '  The Result file is out/junit.xml. This run wrote no such file, so no test counts.']);
});

test('run targeted: a red result exits 0, and a run with no result exits 1', () => {
  // Catches: a red result that exits 1, which the runtime records as a failed call, and a run
  // with no result that exits 0.
  const dir = checkout();
  write(dir, 'src/a.js', 'exports.add = (a, b) => a - b;\n');
  const red = call(dir, ['run', 'targeted']);
  assert.equal(red.status, 0, red.out);
  assert.match(red.lines.at(-1), /: red, \d+ tests?\.$/);
  assert.equal(lastRecord(dir).state, 'red');
  sh(dir, 'checkout', '-q', 'src/a.js');
  for (const mode of ['zero', 'skip', 'nowrite']) {
    const none = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: mode } });
    assert.equal(none.status, 1, `${mode}: ${none.out}`);
    assert.equal(lastRecord(dir).state, 'red', mode);
  }
  // A skip beside a failed test is a result: the failure.
  const skipped = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'skipfail' } });
  assert.equal(skipped.status, 0, skipped.out);
  assert.match(skipped.lines.at(-1), /: red, \d+ tests?\.$/);
});

test('run targeted: the record keeps the fix and the cause of a finding as two reasons', () => {
  const dir = checkout();
  // A finding with its cause in a separate sentence has two reasons in the record, and one
  // finding in the print: the fix on its first line, the cause indented on the next.
  const zero = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'zero' } });
  assert.equal(zero.status, 1, zero.out);
  assert.deepEqual(lastRecord(dir).reasons, ['Give run targeted the path of a test file, or fix the command.',
    'It ran zero tests, and a run with zero tests is red.']);
  write(dir, 'src/a.js', 'exports.add = (a, b) => a - b;\n');
  const fail = call(dir, ['run', 'targeted']);
  assert.equal(fail.status, 0, fail.out);
  assert.deepEqual(fail.lines.slice(0, 2), ['Fix the failed tests of one file, then run targeted again.',
    '  The tests of "tests/a.test.js" failed again when run alone.']);
  assert.deepEqual(lastRecord(dir).reasons, ['Fix the failed tests of one file, then run targeted again.',
    'The tests of "tests/a.test.js" failed again when run alone.']);
  // A finding of one sentence in the record stays one reason.
  const skip = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'skip' } });
  assert.equal(skip.status, 1, skip.out);
  assert.equal(lastRecord(dir).reasons.length, 1);
});

test('run targeted: a failed test that vitest or playwright names by its classname runs again alone', () => {
  for (const mode of ['vitest', 'playwright']) {
    const dir = checkout();
    const got = call(dir, ['run', 'targeted'],
      { env: { FAKE_MODE: mode, FAKE_COUNT: path.join(dir, 'count') } });
    assert.equal(got.status, 0, got.out);
    assert.deepEqual(lastRecord(dir).reruns, [{ file: 'tests/a.test.js', state: 'green' }], mode);
  }
});

test('run targeted: a failed test that passes alone counts as passed, and the line says so', () => {
  const dir = checkout();
  const got = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'once', FAKE_COUNT: path.join(dir, 'count') } });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Make one file pass when run with the other tests.',
    '  "tests/a.test.js" passed only when run alone.']);
  assert.match(got.lines.at(-1), /: green, 1 test, 1 file green only alone\.$/);
  assert.deepEqual(lastRecord(dir).reruns, [{ file: 'tests/a.test.js', state: 'green' }]);
});

test('run: a missing tool and a timeout are red', () => {
  const dir = checkout();
  const inputs = inputsFile(commandsIn({ lint: 'no-such-tool-of-the-test' }));
  const missing = call(dir, ['run', 'lint', '--inputs', inputs]);
  assert.equal(missing.status, 1);
  assert.deepEqual(missing.lines.slice(0, 2), ['Install the tool that the lint command needs.',
    '  The shell exited 127, so the program does not exist or cannot run.']);
  const slow = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'sleep' }, minuteMs: 300 });
  assert.equal(slow.status, 1);
  assert.equal(slow.lines[0], 'Give run targeted fewer files, or raise command_limits_minutes.targeted_checks in qory.yaml.');
  assert.match(slow.lines[1], /^  It ran past its limit of 5 minutes/);
  // A run of one file cannot take fewer.
  const one = call(dir, ['run', 'targeted', 'tests/a.test.js'], { env: { FAKE_MODE: 'sleep' }, minuteMs: 300 });
  assert.equal(one.lines[0], 'Make the targeted command faster, or raise command_limits_minutes.targeted_checks in qory.yaml.');
  assert.equal(lastRecord(dir).timed_out, true);
});

test('run targeted: a run stopped at its limit names each file whose tests all passed', () => {
  // The command is the npm row of vitest, and npx here prints the lines of vitest 5.1.2 with
  // colours, then never ends. Catches: a file with a failed or a skipped test, a file of one
  // project of a workspace, a file that was still running or that is no path of the run named as
  // passed; and a file named from the lines of a tool that prints only single tests.
  const rows = JSON.parse(fs.readFileSync(path.join(composed.folderOf('vitest'),
    'check-commands.json'), 'utf8'));
  const { command } = rows.find((row) => row.when.includes('package-lock.json'));
  const files = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => `tests/${name}.test.ts`);
  const printed = [' RUN  v5.1.2 /work', '', ' \u001b[32m✓\u001b[39m tests/a.test.ts ' +
    '\u001b[2m(\u001b[22m\u001b[2m3 tests\u001b[22m\u001b[2m)\u001b[22m 5ms',
  ' ✓ tests/b.test.ts (1 test) 5ms', ' ❯ tests/c.test.ts (3 tests | 1 failed) 5ms',
  ' ✓ tests/d.test.ts (3 tests | 1 skipped) 5ms', ' ✓ |unit| tests/e.test.ts (3 tests) 5ms',
  '   ✓ adds in tests/f.test.ts 301ms', ' ✓ tests/other.test.ts (3 tests) 5ms',
  '  ✓  1 tests/f.test.ts:3:1 › adds (5ms)'];
  const stopped = (line, given = files) => {
    const dir = checkout(PLAN({ targeted: `| targeted | \`${line}\` | \`**\` | ` +
      '`out/junit.xml` | junit | none | module: vitest |' }));
    write(dir, 'bin/npx', `#!/bin/sh\ncat <<'EOF'\n${printed.join('\n')}\nEOF\nexec sleep 60\n`);
    fs.chmodSync(path.join(dir, 'bin/npx'), 0o755);
    return call(dir, ['run', 'targeted', ...given], { minuteMs: 200,
      env: { PATH: `${path.join(dir, 'bin')}:${process.env.PATH}` } });
  };
  const got = stopped(command);
  assert.equal(got.status, 1, got.out);
  const fewer = ['Give run targeted fewer files, or raise command_limits_minutes.targeted_checks ' +
    'in qory.yaml.', '  It ran past its limit of 5 minutes and was stopped.'];
  assert.deepEqual(got.lines.slice(0, -2), [...fewer, '  Leave out these files: each test ' +
    'passed before the stop.', '  "tests/a.test.ts"', '  "tests/b.test.ts"']);
  assert.match(got.lines.at(-1), /: red\.$/);
  assert.deepEqual(stopped(command, ['tests/b.test.ts', 'tests/c.test.ts']).lines.slice(2, 4),
    ['  Leave out this file: each test passed before the stop.', '  "tests/b.test.ts"']);
  // A command that no module offers has no known line for a file, so no file is named.
  assert.deepEqual(stopped(`${command} --bail=1`).lines.slice(0, -2), fewer);
});

test('run targeted: a tool that lists its unrun tests stops with SIGINT and names the files that passed', () => {
  // npx here writes, on SIGINT, the result file that Playwright 1.66.1 writes: a test that did
  // not run is skipped. Catches: a file with an unrun test, a skipped test or a failed test named
  // as passed; a result file that the run did not write; SIGINT for a tool whose row does not say
  // that it lists unrun tests; and a process that ignores SIGINT and outlives the call.
  const rowOf = (name) => JSON.parse(fs.readFileSync(path.join(composed.folderOf(name),
    'check-commands.json'), 'utf8')).find((row) => row.when.includes('package-lock.json'));
  const result = rowOf('playwright').result.file;
  const files = ['a', 'b', 'c', 'd', 'e'].map((name) => `tests/${name}.spec.ts`);
  const suite = (name, ...states) => `<testsuite tests="${states.length}">${states.map((state, at) =>
    `<testcase name="${name}${at}" classname="${name}.spec.ts">${state}</testcase>`).join('')}</testsuite>`;
  const xml = `<testsuites>${[suite('a', '', ''), suite('b', '', '<skipped/>'), suite('c', '<skipped/>'),
    suite('d', '', '<failure message="x"/>'), suite('e', '')].join('')}</testsuites>`;
  const stopped = (onInt, { name = 'playwright', given = files, before = null } = {}) => {
    const dir = checkout(PLAN({ targeted: `| targeted | \`${rowOf(name).command}\` | \`**\` | ` +
      `\`${result}\` | junit | none | module: ${name} |` }));
    const pid = path.join(tmp, `npx-${count}`);
    if (before) write(dir, result, before);
    write(dir, 'result.xml', xml);
    write(dir, 'npx.js', `const fs = require('fs');
      fs.writeFileSync(${JSON.stringify(pid)}, String(process.pid));
      const save = () => { fs.mkdirSync(${JSON.stringify(path.dirname(result))}, { recursive: true });
        fs.copyFileSync('result.xml', ${JSON.stringify(result)}); };
      process.on('SIGINT', () => { ${onInt} });
      setInterval(() => {}, 1000);\n`);
    write(dir, 'bin/npx', '#!/bin/sh\nexec node npx.js\n');
    fs.chmodSync(path.join(dir, 'bin/npx'), 0o755);
    const started = Date.now();
    const got = call(dir, ['run', 'targeted', ...given], { minuteMs: 300,
      env: { PATH: `${path.join(dir, 'bin')}:${process.env.PATH}` } });
    assert.equal(got.status, 1, got.out);
    assert.ok(!alive(Number(fs.readFileSync(pid, 'utf8'))), 'the tool outlived the call');
    return { lines: got.lines.slice(0, -2), ms: Date.now() - started };
  };
  const fewer = ['Give run targeted fewer files, or raise command_limits_minutes.targeted_checks ' +
    'in qory.yaml.', '  It ran past its limit of 5 minutes and was stopped.'];
  // A stop after the tool wrote its Result file also names the copy of that file.
  const saved = (options) => {
    const { lines } = stopped('save(); process.exit(130);', options);
    assert.match(lines.pop(), /^Read the test results in \.reports\/runs\/\S+-0\.result\.$/);
    return lines;
  };
  assert.deepEqual(saved(), [...fewer, '  Leave out these ' +
    'files: each test passed before the stop.', '  "tests/a.spec.ts"', '  "tests/e.spec.ts"']);
  // With each file passed, no file is left for the next run.
  assert.deepEqual(saved({ given: [files[0], files[4]] }), fewer);
  // The result file of an earlier run shows nothing of this one.
  assert.deepEqual(stopped('process.exit(130);', { before: xml }).lines, fewer);
  assert.deepEqual(stopped('save(); process.exit(130);', { name: 'vitest' }).lines, fewer);
  const deaf = stopped('');
  assert.deepEqual(deaf.lines, fewer);
  assert.ok(deaf.ms < 12000, `the stop took ${deaf.ms} ms`);
});

test('run targeted: a shell that ends on SIGINT leaves the test tool time to write its result', () => {
  // yarn 1 ends at once on SIGINT, and Playwright below it writes its result file later. Catches:
  // a stop of the group as soon as the first process ends.
  const row = JSON.parse(fs.readFileSync(path.join(composed.folderOf('playwright'),
    'check-commands.json'), 'utf8')).find((one) => one.when.includes('yarn.lock'));
  const dir = checkout(PLAN({ targeted: `| targeted | \`${row.command}\` | \`**\` | ` +
    `\`${row.result.file}\` | junit | none | module: playwright |` }));
  write(dir, 'tool.js', `const fs = require('fs');
    process.on('SIGINT', () => setTimeout(() => {
      fs.mkdirSync(${JSON.stringify(path.dirname(row.result.file))}, { recursive: true });
      fs.writeFileSync(${JSON.stringify(row.result.file)}, '<testsuite tests="2"><testcase name="a" ' +
        'classname="tests/a.spec.ts"/><testcase name="b" classname="tests/b.spec.ts"><skipped/></testcase></testsuite>');
      process.exit(130);
    }, 1000));
    setInterval(() => {}, 1000);\n`);
  write(dir, 'bin/yarn', `#!/usr/bin/env node
    require('child_process').spawn('node', ['tool.js'], { stdio: 'inherit' });
    process.on('SIGINT', () => process.exit(130));\n`);
  fs.chmodSync(path.join(dir, 'bin/yarn'), 0o755);
  const got = call(dir, ['run', 'targeted', 'tests/a.spec.ts', 'tests/b.spec.ts'], { minuteMs: 300,
    env: { PATH: `${path.join(dir, 'bin')}:${process.env.PATH}` } });
  assert.deepEqual(got.lines.slice(2, -2), ['  Leave out this file: each test passed before the stop.',
    '  "tests/a.spec.ts"', readLine(lastRecord(dir).result_files[0])], got.out);
});

test('run and probe: at the limit of 60 minutes, a timeout gives a step other than a higher limit', () => {
  const dir = checkout();
  const most = inputsFile(commandsIn(LINT, { targeted_checks: 60, fast_checks: 60 }));
  // A minute lasts 5 ms here, so the limit of 60 minutes lasts 300 ms.
  const slow = call(dir, ['run', 'targeted', '--inputs', most], { env: { FAKE_MODE: 'sleep' }, minuteMs: 5 });
  assert.equal(slow.status, 1, slow.out);
  assert.deepEqual(slow.lines.slice(0, 2), ['Give run targeted fewer files, or make the targeted command faster.',
    '  It ran past its limit of 60 minutes and was stopped, the most that qory.yaml allows.']);
  write(dir, 'tool/lint.js', 'setInterval(() => {}, 1000);\n');
  const lint = call(dir, ['run', 'lint', '--inputs', most], { minuteMs: 5 });
  assert.equal(lint.lines[0], 'Split the lint command into faster commands.');
  sh(dir, 'checkout', '-q', 'tool/lint.js');
  write(dir, 'tests/b.test.js', '\n');
  sh(dir, 'add', 'tests/b.test.js');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'b');
  const stuck = call(dir, ['run', 'targeted', '--inputs', most], { env: { FAKE_MODE: 'stuck' }, minuteMs: 5 });
  assert.ok(stuck.lines.includes('Fix each failed test, or give run targeted fewer files.'), stuck.out);
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = () => { for (;;); };'));
  const probe = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js', '--inputs', most], { minuteMs: 20 });
  assert.equal(probe.status, 4, probe.out);
  assert.equal(probe.lines[0], 'Probe a faster test file: the limit is already the most, 60 minutes.');
});

test('run: a result file that the run did not write is red', () => {
  const dir = checkout();
  assert.equal(call(dir, ['run', 'targeted']).status, 0);
  const stale = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'nowrite' } });
  assert.equal(stale.status, 1);
  assert.equal(stale.lines[1], '  The Result file is out/junit.xml. This run wrote no such file, so no ' +
    'test counts.');
});

test('run: lint by its exit status, a kind with no command, and wrong arguments', () => {
  const dir = checkout();
  const inputs = inputsFile(commandsIn(LINT));
  assert.equal(call(dir, ['run', 'lint', '--inputs', inputs]).status, 0);
  const red = call(dir, ['run', 'lint', '--inputs', inputs], { env: { FAKE_LINT: '1' } });
  assert.equal(red.status, 0);
  assert.deepEqual(red.lines.slice(0, 2), ['Fix what the lint command reports, then run lint again.',
    '  It exited 2.']);
  // A kind that qory.yaml does not set runs nothing, and so does each kind outside a run.
  for (const argv of [['run', 'types', '--inputs', inputs], ['run', 'lint']]) {
    const none = call(dir, argv);
    assert.equal(none.status, 0, none.out);
    assert.match(none.lines.at(-1), /^Ran no (types|lint) command on [0-9a-f]{12}: qory\.yaml sets none\.$/);
  }
  assert.equal(call(dir, ['run', 'locked']).status, 3);
  assert.equal(call(dir, ['run', 'locked', 'ac-x']).status, 2);
  assert.equal(call(dir, ['run', 'lint', 'a.js']).status, 2);
  for (const bad of ['../a.js', '-x', '/etc/passwd', 'a\nb.js', 'a/./b.js', 'a//b.js']) {
    assert.equal(call(dir, ['run', 'targeted', bad]).status, 2, bad);
  }
});

test('run: the command comes from the newest pulled version, never from a draft', () => {
  const dir = checkout();
  write(dir, '.qory/artifacts/build-plan.md', PLAN({ targeted: '| targeted | `no-such-tool-x` | `**` | `out/junit.xml` | junit | none | x |' }));
  assert.equal(call(dir, ['run', 'targeted']).status, 0);
  write(dir, '.qory/artifacts/build-plan/main/v2/build-plan.md', PLAN({ targeted: NO_TOOL }));
  // A version folder that index.json does not list is no pulled version.
  assert.equal(call(dir, ['run', 'targeted']).status, 0);
  assert.equal(lastRecord(dir).build_plan, 1);
  pulled(dir, 2);
  assert.equal(call(dir, ['run', 'targeted']).status, 1);
  assert.equal(lastRecord(dir).build_plan, 2);
});

test('scope: a version folder of a wider build plan that the pull did not write counts as none', () => {
  const dir = checkout();
  write(dir, 'tool/lint.js', 'process.exitCode = 0; // changed\n');
  answered(call(dir, ['scope', 'deliverable:d-1']));
  write(dir, '.qory/artifacts/build-plan/main/v9/build-plan.md', PLAN().replace('`src/a.js`, `lib/`', '`src/a.js`, `tool/`'));
  const got = call(dir, ['scope', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines[1], /which build plan version 1 lists as src\/a\.js, lib\/\.$/);
});

test('run: a withdrawn build plan counts as none until a later push', () => {
  const dir = checkout();
  // Version 2 withdraws the build plan: qory pulls nothing of it, and version 1 stays.
  pulled(dir, 2);
  const index = JSON.parse(fs.readFileSync(path.join(dir, '.qory/artifacts/index.json'), 'utf8'));
  index.artifacts[0].versions[0].withdrawn = true;
  write(dir, '.qory/artifacts/index.json', JSON.stringify(index));
  const got = call(dir, ['run', 'targeted']);
  assert.equal(got.status, 3, got.out);
  assert.equal(got.lines[0], 'Push the build plan again, then pull the artifacts: index.json ' +
    'lists build-plan as withdrawn.');
  // Version 3, a push after the withdrawal, is the build plan again.
  index.artifacts[0].versions.unshift({ id: 'ver_3', number: 3,
    writer: { kind: 'run', run_id: 'run_1' }, files: [] });
  index.artifacts[0].newest_version = 3;
  write(dir, '.qory/artifacts/index.json', JSON.stringify(index));
  write(dir, '.qory/artifacts/build-plan/main/v3/build-plan.md', PLAN());
  assert.equal(call(dir, ['run', 'targeted']).status, 0);
  assert.equal(lastRecord(dir).build_plan, 3);
});

test('run: no artifact folder, no index.json or no build plan exits 3', () => {
  const dir = checkout();
  fs.rmSync(path.join(dir, '.qory/artifacts/build-plan'), { recursive: true });
  const got = call(dir, ['run', 'targeted']);
  assert.equal(got.status, 3);
  assert.match(got.lines[0], /^Name a file that exists and can be read\.$/);
  assert.equal(got.lines[1], '  build-plan version 1 cannot be read.');
  write(dir, '.qory/artifacts/index.json', JSON.stringify({ artifacts: [] }));
  assert.match(call(dir, ['run', 'targeted']).lines[0], /^Push the build plan, then pull the artifacts: index\.json lists no version of build-plan\.$/);
  fs.rmSync(path.join(dir, '.qory/artifacts/index.json'));
  assert.equal(call(dir, ['run', 'targeted']).lines[0],
    'Pull the artifacts, then run the verb again: the artifact folder has no index.json.');
});

// ---- the fast track: the commands of the approved proposal -------------------------------

// A proposal with the sections that readPlan reads: the track and the Commands table.
const FAST_TRACK = 'Fast track: a text that the product shows. The label "Go" becomes "OK" in ' +
  '`locales/en.json`.\n\nReason: only the shown words change.';
const proposalText = (track, commands) => ['## Summary', '', 'A label changes.', '', '## Track', '',
  track, '', '## Commands', '', '| Kind | Command | Test files | Result file | Result format | Rerun | Source |', '|---|---|---|---|---|---|---|',
  ...commands, ''].join('\n');
const COMMAND_ROWS = ['| serve | `node tool/serve.js` | none | none | none | none | repository: package.json:12 |'];

test('the skills of the plans and of the proposal list the rule for a repository with no suite', () => {
  const text = (file) => fs.readFileSync(path.join(MODULES, 'software-factory', file), 'utf8')
    .replace(/\s+/g, ' ');
  const lists = {
    'skills/planning-builds/SKILL.md': ['make the first deliverable, `d-1`, create it',
      '`plan: d-1` as their Source'],
    'skills/checking-build-plans/SKILL.md': ['is a finding unless deliverable `d-<N>` creates ' +
      'that command'],
  };
  for (const [file, sentences] of Object.entries(lists)) {
    for (const sentence of sentences) assert.ok(text(file).includes(sentence), `${file}: ${sentence}`);
  }
  // No plan or proposal has a lint, types, build or full row.
  for (const file of ['skills/planning-builds/SKILL.md', 'skills/writing-proposals/SKILL.md',
    'agents/proposal-writer.md', 'agents/build-planner.md']) {
    assert.doesNotMatch(text(file), /Never write `none` in `full`|`full` row/, file);
  }
});

test('the skill of the plans writes one targeted row per test tool, with {path} or {folder}',
  () => {
  // Catches: the rule of one targeted row, which leaves a repository with two test tools
  // with one row or with no plan.
  const skill = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/planning-builds/SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  for (const sentence of ['One `targeted` row per test tool', 'one row per test tool. Write ' +
    '`{path}` where the paths of the test files go, or `{folder}` where their folder goes',
  'no file matches the globs of two targeted rows', 'Copy each `targeted` line into a ' +
    'separate row']) {
    assert.ok(skill.includes(sentence), sentence);
  }
  for (const old of ['write no second `targeted` row', 'read one `targeted` row',
    'two `targeted` lines or more']) {
    assert.ok(!skill.includes(old), old);
  }
});

// approvedProposal adds proposal version 1 to the artifact folder, approved unless approved is
// null, and with no file when text is null.
function approvedProposal(folder, text, approved = 'ver_p1') {
  const index = JSON.parse(fs.readFileSync(path.join(folder, 'index.json'), 'utf8'));
  index.artifacts.push({ type: 'proposal', name: 'main', approved_version: approved,
    newest_version: 1, versions: [{ id: 'ver_p1', number: 1, writer: { kind: 'person' },
      files: [] }] });
  fs.writeFileSync(path.join(folder, 'index.json'), JSON.stringify(index));
  if (text !== null) write(folder, 'proposal/main/v1/proposal.md', text);
}

// proposed returns the path of an inputs.json whose qory.start_artifacts is a copy of the
// artifact folder of dir with proposal version 1 added, approved unless approved is null, and
// with its file unless file is false. track is the member track of the inputs, the track of
// the run, which Qory Apiary sets; with null, the file has no such member. commands are the
// commands that qory.yaml sets.
function proposed(dir, text, { approved = 'ver_p1', file = true, track = 'fast-track',
  commands = {} } = {}) {
  const folder = snapshot(dir);
  approvedProposal(folder, file ? text : null, approved);
  return inputsFile({ ...(track === null ? {} : { track }),
    qory: { harness_extensions: {}, commands, start_artifacts: folder } });
}

test('run: on the fast track, lint and build run the commands of qory.yaml', () => {
  const dir = checkout();
  const inputs = proposed(dir, proposalText(FAST_TRACK, COMMAND_ROWS), { commands: LINT });
  const lint = call(dir, ['run', 'lint', '--inputs', inputs]);
  assert.equal(lint.status, 0, lint.out);
  assert.match(lint.lines.at(-1), /^Ran lint on [0-9a-f]{12}: green\.$/);
  assert.equal(lastRecord(dir).build_plan, null);
  assert.equal(call(dir, ['run', 'lint', '--inputs', inputs], { env: { FAKE_LINT: '1' } }).status, 0);
  const build = call(dir, ['run', 'build', '--inputs', inputs]);
  assert.equal(build.status, 0, build.out);
  assert.match(build.lines.at(-1),
    /^Ran no build command on [0-9a-f]{12}: qory\.yaml sets none\.$/);
});

// STARTED is the build tool of startRepo: it fails without the ignored file deps/lib.js, without
// SITE_URL, with BROKEN in src/a.js, and with the untracked file src/new.js.
const STARTED = `const fs = require('fs');
if (!fs.existsSync('deps/lib.js')) { console.log('deps/lib.js is missing'); process.exit(1); }
if (!process.env.SITE_URL) { console.log('Missing required env var: SITE_URL'); process.exit(1); }
if (fs.readFileSync('src/a.js', 'utf8').includes('BROKEN')) process.exit(1);
if (fs.existsSync('src/new.js')) process.exit(1);
`;

// startRepo returns a checkout whose start commit has the build tool STARTED, a later commit
// that breaks the build, an ignored deps/lib.js and an untracked src/new.js, with start and
// head, its two commits.
function startRepo() {
  const dir = checkout(null);
  const start = commitFiles(dir, 'tools', { 'tool/build.js': STARTED,
    '.gitignore': '.qory/\ndeps/\n' });
  write(dir, 'deps/lib.js', 'exports.x = 1;\n');
  const head = commitFiles(dir, 'change', { 'src/a.js': '// BROKEN\n' });
  write(dir, 'src/new.js', 'exports.y = 2;\n');
  return { dir, start, head };
}

const startCopies = () => fs.readdirSync(temporary).filter((name) => name.startsWith('qory-start-'));

// ledgerAt writes the build ledger of the checkout dir with one row of Implement plan at base.
const ledgerAt = (dir, base) => write(dir, '.qory/artifacts/.reports/build-ledger.json',
  JSON.stringify({ steps: [{ id: 'deliverable:d-1', pass: 1, kind: 'deliverable',
    workflow: 'implement-plan', inputs: 'a'.repeat(64), state: 'failed', base, attempts: [],
    replays: 0, started_at: '2026-11-15T10:00:00Z', ended_at: '2026-11-15T10:00:00Z' }],
  escalations: [] }));

test('run --start: the install runs in the checkout, not in the copy of the start commit', () => {
  // Catches: an install into the copy at the start commit, which run removes after the check,
  // so the packages are missing in the checkout.
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  commitFiles(dir, 'change', { 'src/b.js': 'exports.b = 1;\n' });
  ledgerAt(dir, start);
  const home = fs.mkdtempSync(path.join(tmp, 'install-start-'));
  const plugin = composed.runHome(home);
  const inputs = path.join(home, 'inputs.json');
  const order = path.join(home, 'order.txt');
  const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  const note = `${process.execPath} -e ${JSON.stringify(`require('fs').appendFileSync(` +
    `${JSON.stringify(order)}, process.cwd() + '\\n')`)}`;
  fs.writeFileSync(inputs, JSON.stringify({ ...data, qory: { ...data.qory, install: note } }));
  const env = { QORY_RUN_ID: 'run_1', HOME: fs.mkdtempSync(path.join(tmp, 'home-')) };
  const ran = call(dir, ['run', 'targeted', '--inputs', inputs, '--start', 'tests/a.test.js'],
    { plugin, env });
  assert.equal(ran.status, 0, ran.out);
  assert.match(ran.lines.at(-1),
    /^Ran targeted on the start commit [0-9a-f]{12}: green, 1 test\.$/);
  assert.equal(fs.readFileSync(order, 'utf8'), `${fs.realpathSync(dir)}\n`);
});

test('run --start: runs the check in a copy of the start commit with the ignored files, and ' +
  'removes it', () => {
  const { dir, start, head } = startRepo();
  const inputs = inputsFile({ qory: { harness_extensions: {}, commands: {
    build: 'node tool/build.js' } } });
  ledgerAt(dir, start);
  const env = { SITE_URL: 'http://localhost:3000' };
  const here = call(dir, ['run', 'build', '--inputs', inputs], { env });
  assert.equal(here.status, 0, here.out);
  assert.match(here.lines.at(-1), /^Ran build on [0-9a-f]{12} with uncommitted changes: red\.$/);
  const green = call(dir, ['run', 'build', '--inputs', inputs, '--start'], { env });
  assert.equal(green.status, 0, green.out);
  assert.equal(green.lines.at(-1), `Ran build on the start commit ${start.slice(0, 12)}: green.`);
  const record = lastRecord(dir);
  assert.deepEqual([record.commit, record.state, record.clean], [start, 'green', true]);
  assert.deepEqual(startCopies(), []);
  // Red at the start commit too, for the variable that is not set.
  const red = call(dir, ['run', 'build', '--start', '--inputs', inputs]);
  assert.equal(red.status, 0, red.out);
  assert.equal(red.lines.at(-1), `Ran build on the start commit ${start.slice(0, 12)}: red.`);
  const log = path.join(dir, '.qory/artifacts/.reports/runs', `${lastRecord(dir).logs[0]}`);
  assert.match(fs.readFileSync(log, 'utf8'), /Missing required env var: SITE_URL/);
  assert.deepEqual(startCopies(), []);
  // The checkout is as it was.
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  assert.ok(fs.existsSync(path.join(dir, 'src/new.js')));
});

test('run --start: the start commit is the base of the first row in the build ledger; with ' +
  'none, --start exits 3', () => {
  const { dir, start } = startRepo();
  const inputs = inputsFile({ qory: { harness_extensions: {}, commands: {
    build: 'node tool/build.js' } } });
  const env = { SITE_URL: 'http://localhost:3000' };
  const none = call(dir, ['run', 'build', '--start', '--inputs', inputs], { env });
  assert.equal(none.status, 3, none.out);
  assert.equal(none.lines[0], 'Run --start only after step begin, from the checkout of the work.');
  ledgerAt(dir, start);
  const atBase = call(dir, ['run', 'build', '--start', '--inputs', inputs], { env });
  assert.equal(atBase.lines.at(-1), `Ran build on the start commit ${start.slice(0, 12)}: green.`,
    atBase.out);
  assert.deepEqual(startCopies(), []);
});

test('run --start: after a member\'s session rewrote its commits, it is a commit before the change',
  () => {
    // Catches: the base of a later step, which has the change of the first one, so that a check
    // that this change made red is red there too and counts as not its fault.
    const dir = checkout(null);
    const before = commitFiles(dir, 'tools', { 'tool/build.js': STARTED,
      '.gitignore': '.qory/\ndeps/\n' });
    write(dir, 'deps/lib.js', 'exports.x = 1;\n');
    const start = commitFiles(dir, 'left', { 'notes/left.txt': 'left\n' });
    sh(dir, 'reset', '-q', '--soft', 'HEAD~1');
    const kept = commitFiles(dir, 'kept', { 'src/a.js': '// BROKEN\n' });
    ledgerAt(dir, start);
    const file = path.join(dir, '.qory/artifacts/.reports/build-ledger.json');
    const ledger = JSON.parse(fs.readFileSync(file, 'utf8'));
    ledger.steps.push({ ...ledger.steps[0], id: 'deliverable:d-2', base: kept });
    fs.writeFileSync(file, JSON.stringify(ledger));
    commitFiles(dir, 'more', { 'src/b.js': 'exports.b = 1;\n' });
    const inputs = inputsFile({ qory: { harness_extensions: {}, commands: {
      build: 'node tool/build.js' } } });
    const last = (deps) => call(dir, ['run', 'build', '--start', '--inputs', inputs],
      { ...deps, env: { SITE_URL: 'http://localhost:3000' } }).lines.at(-1);
    assert.equal(last(memberDeps()),
      `Ran build on the start commit ${before.slice(0, 12)}: green.`);
    // On a machine, it is the first base that HEAD descends from, as before.
    assert.equal(last(memberDeps({}, true)),
      `Ran build on the start commit ${kept.slice(0, 12)}: red.`);
    assert.deepEqual(startCopies(), []);
  });

test('run --start: in fix-failed-checks, it is the commit before the fix', () => {
  // Catches: a fix that is held back for a failure of the commit it repairs, because the start
  // commit is that of a build ledger, or because --start finds none.
  const { dir, start, head } = startRepo();
  fs.rmSync(path.join(dir, 'src/new.js'));
  write(dir, 'src/a.js', 'exports.a = 1;\n');
  const home = fs.mkdtempSync(path.join(tmp, 'fix-start-'));
  const plugin = composed.runHome(home, { workflow: { name: 'fix-failed-checks' },
    commands: { build: 'node tool/build.js' }, start_artifacts: home });
  fs.writeFileSync(path.join(home, 'index.json'), JSON.stringify({ artifacts: [] }));
  const inputs = path.join(home, 'inputs.json');
  const env = { QORY_RUN_ID: 'run_1', SITE_URL: 'http://localhost:3000' };
  const build = (...more) => call(dir, ['run', 'build', '--inputs', inputs, ...more],
    { plugin, env }).lines.at(-1);
  assert.match(build(), /: green\.$/);
  const red = `Ran build on the start commit ${head.slice(0, 12)}: red.`;
  assert.equal(build('--start'), red);
  ledgerAt(dir, start);
  assert.equal(build('--start'), red);
  assert.deepEqual(startCopies(), []);
});

// MARKS is a test tool that reads the tests of each path from its lines "pass <name>", "skip
// <name>" and "fail <name>", writes out/junit.xml and adds its folder and its paths to the file
// FAKE_RAN. With FAKE_NOFILE the result file names no file. A line "stop" skips every test of the
// run and exits 1, as a tool does whose setup fails, and a line "wait" makes the run take 10 s.
const MARKS = `const fs = require('fs');
${OOM}const files = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_RAN, JSON.stringify([process.cwd(), files]) + '\\n');
const lines = files.flatMap((file) => fs.readFileSync(file, 'utf8').split('\\n').filter(Boolean)
  .map((line) => [file, ...line.split(' ')]));
const stop = lines.some((one) => one[1] === 'stop');
if (lines.some((one) => one[1] === 'wait') || (files.length === 1 && lines.some((one) => one[1] === 'slow'))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10000);
const cases = lines.filter((one) => one[2]).map(([file, state, name]) => '<testcase name="' + name + '"' +
  (process.env.FAKE_NOFILE ? '' : ' file="' + file + '"') + '>' + (state === 'skip' || stop ? '<skipped/>'
    : state === 'fail' ? '<failure message="x"/>' : '') + '</testcase>');
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/junit.xml', '<testsuite>' + cases.join('') + '</testsuite>');
process.exit(stop || lines.some((one) => one[1] === 'fail') ? Number(process.env.FAKE_EXIT || 1) : 0);
`;

// skipRepo returns { dir, start, run } of a checkout whose start commit has the test files before
// and a later commit the test files after, each by its name below tests/. run calls run targeted
// with the paths, and returns the call with ran, the calls of the tool: [folder, paths] each.
// With port, the app of the build plan answers there, and starts in the later commit only.
function skipRepo(before, after = {}, port = null) {
  const plan = PLAN({ targeted: '| targeted | `node tool/marks.js` | `**` | ' +
    '`out/junit.xml` | junit | none | repository: `package.json` |', serve: port && '| serve | ' +
    `\`test -f src/b.js && node tool/serve.js ${port}\` | none | none | none | none | x |` });
  const dir = checkout(port ? plan.replace('Two deliverables.',
    `Two deliverables.\n\nApp address: \`http://127.0.0.1:${port}/\``) : plan);
  const under = (files) => Object.fromEntries(Object.entries(files).map(([name, text]) =>
    [`tests/${name}`, `${text.join('\n')}\n`]));
  const start = commitFiles(dir, 'start', { 'tool/marks.js': MARKS, '.gitignore': '.qory/\nout/\n',
    ...(port ? { 'tool/serve.js': SERVE } : {}), ...under(before) });
  commitFiles(dir, 'change', { 'src/b.js': 'exports.b = 1;\n', ...under(after) });
  ledgerAt(dir, start);
  const run = (paths, { env = {}, inputs, ...rest } = {}) => {
    const file = path.join(fs.mkdtempSync(path.join(tmp, 'ran-')), 'ran');
    const got = call(dir, ['run', 'targeted', ...paths, ...(inputs ? ['--inputs', inputs] : [])], { env: { FAKE_RAN: file, ...env }, ...rest });
    const ran = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)
      .map((line) => JSON.parse(line)) : [];
    assert.deepEqual(startCopies(), []);
    return { ...got, ran };
  };
  return { dir, start, run };
}

test('run targeted: a test that is skipped on the start commit too is not red, and is named', () => {
  // Catches: 31 tests that were skipped before the work make every run of the work red.
  const { dir, start, run } = skipRepo({ 'a.js': ['pass one', 'skip two', 'skip three'],
    'b.js': ['skip four'], 'c.js': ['pass five'] });
  const paths = ['tests/a.js', 'tests/b.js', 'tests/c.js'];
  const got = run(paths);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 3), ['Name these files in your report: 3 tests are skipped, ' +
    'as on the start commit.', '  "tests/a.js"', '  "tests/b.js"']);
  assert.match(got.lines.at(-1),
    /^Ran targeted on [0-9a-f]{12}: green, 5 tests, 3 skipped as before\.$/);
  // The second run is in a copy of the start commit, with only the files of the skipped tests.
  assert.deepEqual(got.ran.map((one) => one[1]), [paths, paths.slice(0, 2)]);
  assert.notEqual(got.ran[1][0], got.ran[0][0]);
  const record = lastRecord(dir);
  assert.deepEqual([record.state, record.skipped_at_start, record.start_skips[0].commit],
    ['green', { tests: 3, names: paths.slice(0, 2) }, start]);
  // The next run has the answer in the record.
  const next = run(paths);
  assert.deepEqual([next.ran.length, next.lines.at(-1)], [1, got.lines.at(-1)]);
  const alone = run(['tests/b.js']);
  assert.equal(alone.status, 0, alone.out);
  assert.deepEqual(alone.lines.slice(0, 2), ['Name this file in your report: 1 test is skipped, as ' +
    'on the start commit.', '  "tests/b.js"']);
  assert.match(alone.lines.at(-1),
    /^Ran targeted on [0-9a-f]{12}: not run, 1 test skipped on the start commit too\.$/);
  assert.equal(lastRecord(dir).state, 'none');
});

// fixRepo returns { dir, start, run, file } of a session of the workflow whose checkout has the test
// files before, each by its name below tests/ with the lines of MARKS. run calls run targeted
// --row 1, which runs every test file, with --failed for each path of failed and the arguments of
// more. file writes a test file. log is the text of the log of the failed check, null for none,
// and locked the names of the files that the acceptance lock lists.
function fixRepo(before, { workflow = 'fix-failed-checks', log = 'FAIL tests/named.js', locked = [] } = {}) {
  const all = "(process.argv[2] ? process.argv.slice(2) : fs.readdirSync('tests').map((one) => 'tests/' + one))";
  const dir = checkout(PLAN({ targeted: '| targeted | `node tool/marks.js` | `**` | ' +
    '`out/junit.xml` | junit | none | repository: `package.json` |' }));
  sh(dir, 'rm', '-q', 'tests/a.test.js');
  const text = (lines) => `${lines.join('\n')}\n`;
  const start = commitFiles(dir, 'start', { '.gitignore': '.qory/\nout/\n',
    'tool/marks.js': MARKS.replace('process.argv.slice(2)', all),
    ...Object.fromEntries(Object.entries(before).map(([name, lines]) =>
      [`tests/${name}`, text(lines)])) });
  const store = path.join(dir, '.qory/artifacts');
  if (locked.length) {
    composed.storeLock(store, locked.map((name) => [`tests/${name}`, text(before[name])]), start);
  }
  if (log !== null) write(dir, '.qory/artifacts/.reports/failed-checks/1.log', log);
  const home = fs.mkdtempSync(path.join(tmp, 'fix-home-'));
  const plugin = composed.runHome(home, { workflow: { name: workflow }, start_artifacts: store,
    start_commits: [{ path: dir, commit: start }] });
  write(home, 'bin/qory', `#!/bin/sh\necho '${store}'\n`);
  fs.chmodSync(path.join(home, 'bin/qory'), 0o755);
  const run = (failed = ['tests/named.js'], env = {}, more = ['--row', '1'], options = {}) => {
    const got = call(dir, ['run', 'targeted', ...more, '--inputs', path.join(home, 'inputs.json'),
      ...failed.flatMap((one) => ['--failed', one])], { plugin, env: { QORY_RUN_ID: 'run_1',
      QORY_RUN_REPOSITORIES: 'web', PATH: `${path.join(home, 'bin')}:${process.env.PATH}`, FAKE_RAN: path.join(home, 'ran'), ...env },
    ...options });
    return { ...got, state: /: (green|red|not run)\b/.exec(got.lines.at(-1))?.[1] };
  };
  return { dir, start, run, file: (name, lines) => write(dir, `tests/${name}`, text(lines)) };
}
const OLD_RED = { 'named.js': ['pass one'], 'old.js': ['fail two'], 'skips.js': ['pass three', 'skip four'],
  'good.js': ['pass five', 'pass six'] };

test('run targeted --failed: a test that was red before the fix does not hold it, and is listed', () => {
  // Catches: a right fix that is set aside for a test file that fails the same way without it.
  const { dir, run, file } = fixRepo(OLD_RED);
  const first = run();
  assert.equal(first.status, 0, first.out);
  assert.match(first.lines.at(-1), /^Ran targeted row 1 on [0-9a-f]{12}: green, 6 tests, 1 failed as before, 1 skipped as before\.$/);
  const listed = (got) => got.lines.slice(got.lines.findIndex((one) => one.startsWith('Red before')),
    got.lines.findIndex((one) => one.startsWith('Skipped before')) + 2);
  assert.deepEqual(listed(first), ['Red before the fix, so these do not count:', '  "tests/old.js": x',
    'Skipped before the fix, so these do not count:', '  "tests/skips.js"']);
  assert.equal(lastRecord(dir).first_call.length, 1);
  write(dir, 'src/a.js', 'exports.fixed = 1;\n');
  const after = run();
  assert.equal(after.state, 'green', after.out);
  assert.deepEqual(listed(after), listed(first));
  assert.equal(lastRecord(dir).first_call, undefined);
  // The old failure runs no second time alone, and a commit of another fix keeps the first call.
  assert.deepEqual(lastRecord(dir).reruns, []);
  commitFiles(dir, 'fix', { 'src/a.js': 'exports.fixed = 2;\n' });
  assert.equal(run().state, 'green');
  // Each test that is red or skipped now, and was not, is red: in a new file and in an old one.
  for (const [name, lines, more] of [['good.js', ['fail five', 'pass six'], /the failed tests of one file/],
    ['old.js', ['fail two', 'fail seven'], /the failed tests of one file/],
    ['good.js', ['pass five', 'skip six'], /Remove (the|each) skip/],
    ['old.js', ['fail two', 'skip seven'], /Its skipped test did not run after a failure/]]) {
    file(name, lines);
    const got = run();
    assert.equal(got.state, 'red', got.out);
    assert.match(got.out, more);
    file(name, OLD_RED[name]);
  }
  assert.equal(run().state, 'green');
});

test('run targeted --failed: a test that the log names stays red, before the fix and after it', () => {
  const { dir, run, file } = fixRepo({ ...OLD_RED, 'named.js': ['fail one'] });
  const first = run();
  assert.equal(first.state, 'red', first.out);
  assert.match(first.out, /"tests\/old\.js": x/);
  assert.doesNotMatch(first.out, /"tests\/named\.js": x/);
  write(dir, 'src/a.js', 'exports.fixed = 1;\n');
  assert.equal(run().state, 'red');
  // The names of the first call count too, so a later call with fewer excuses no more.
  assert.equal(run(['tests/good.js']).state, 'red');
  file('named.js', ['pass one']);
  assert.equal(run().state, 'green');
  file('named.js', ['skip one']);
  assert.equal(run().state, 'red');
});

test('run targeted --failed: a test that the log names stays red, whatever the paths of --failed', () => {
  // Catches: a wrong or a missing path in the report of an agent that excuses a test of the log.
  for (const log of ['FAIL tests/named.js', '[31mFAIL[0m [2mtests/[22m[1mnamed.js[22m',
    '  1) /home/runner/web/tests/named.js:3:5 > other', 'x other.js > one']) {
    const { dir, run } = fixRepo({ ...OLD_RED, 'named.js': ['fail one'] }, { log });
    for (const failed of [['tests/nope.js'], ['tests/good.js']]) {
      const got = run(failed);
      assert.equal(got.state, 'red', `${log}\n${got.out}`);
      assert.match(got.out, /"tests\/old\.js": x/);
      assert.doesNotMatch(got.out, /"tests\/named\.js": x/);
    }
    assert.equal(lastRecord(dir).first_call, undefined);
  }
  // A part of a longer path or name is none.
  const parts = { ...OLD_RED, 'old-ones.js': ['fail re-use(1)'] };
  for (const log of ['FAIL tests/old.jsx, tests/old-ones.js.snap', 'FAIL my-tests/old.js', 'two_more, two-fold, re-use(12)']) {
    assert.equal(fixRepo(parts, { log }).run().state, 'green', log);
  }
  assert.equal(fixRepo(parts, { log: 'x > re-use(1)' }).run().state, 'red');
});

test('run targeted --failed: a run alone that the limit cuts leaves the first call as it is', () => {
  // Catches: old red tests that hold the fix, because the limit cut a run of one file alone.
  const before = { ...OLD_RED, 'old.js': ['fail two', 'slow'] };
  const { run, dir } = fixRepo(before);
  const got = run(undefined, {}, undefined, { minuteMs: 600 });
  assert.equal(got.state, 'green', got.out);
  assert.equal(lastRecord(dir).first_call.length, 1);
  // The run alone of the test of the log is cut, and the next call excuses the old one.
  const named = fixRepo({ ...before, 'named.js': ['fail one', 'slow'] });
  assert.equal(named.run(undefined, {}, undefined, { minuteMs: 600 }).state, 'red');
  assert.equal(lastRecord(named.dir).first_call.length, 1);
  named.file('named.js', ['pass one']);
  assert.equal(named.run().state, 'green');
});

test('run targeted --failed: two tests with one name in one file are excused only when both were red', () => {
  // Catches: a test that the fix breaks, taken for the old failure of the other with its name.
  const { run, file } = fixRepo({ ...OLD_RED, 'old.js': ['fail same', 'pass same'] });
  assert.equal(run().state, 'red');
  file('old.js', ['pass same', 'fail same']);
  assert.equal(run().state, 'red');
  const both = fixRepo({ ...OLD_RED, 'old.js': ['fail same', 'fail same'] });
  assert.equal(both.run().state, 'green');
  assert.equal(both.run().state, 'green');
});

test('run targeted --failed: another exit status than that of the first call is red', () => {
  // Catches: an error outside the tests, which only the exit status shows, below an old red test.
  const { run } = fixRepo(OLD_RED);
  assert.equal(run().state, 'green');
  const got = run(undefined, { FAKE_EXIT: '9' });
  assert.equal(got.state, 'red', got.out);
  assert.match(got.out, /Find why the targeted command exited 9, then run it again\.\n +The first call exited 1\./);
});

test('run targeted --failed: with fewer failed tests, another exit status is no reason', () => {
  // Catches: a right fix refused with a tool that exits with the number of failed tests.
  const { run, file } = fixRepo({ ...OLD_RED, 'named.js': ['fail one'] });
  assert.equal(run(undefined, { FAKE_EXIT: '2' }).state, 'red');
  file('named.js', ['pass one']);
  const got = run(undefined, { FAKE_EXIT: '1' });
  assert.equal(got.state, 'green', got.out);
  assert.match(got.out, /"tests\/old\.js": x/);
});

test('run targeted --failed: a locked check stays red', () => {
  const { run } = fixRepo(OLD_RED, { locked: ['old.js'] });
  assert.equal(run().state, 'red');
  assert.equal(run().state, 'red');
});

test('run targeted --failed: a call after a change is no first call', () => {
  // Catches: an agent that changes a file, makes the first call, and so excuses what it broke.
  const { dir, run, file } = fixRepo({ ...OLD_RED, 'old.js': ['pass two'] });
  file('old.js', ['fail two']);
  assert.equal(run().state, 'red');
  commitFiles(dir, 'change', {});
  assert.equal(run().state, 'red');
  assert.ok(records(dir).every((one) => one.first_call === undefined));
  // A clean call on the start commit stays the first one, whatever a later call finds.
  const kept = fixRepo(OLD_RED);
  assert.equal(kept.run().state, 'green');
  kept.file('good.js', ['fail five', 'pass six']);
  assert.equal(kept.run().state, 'red');
  assert.equal(kept.run().state, 'red');
});

test('run targeted --failed: a call with no result of its tests excuses nothing', () => {
  const { dir, run, file } = fixRepo(OLD_RED);
  const { env, memoryEvents } = short();
  assert.equal(run(undefined, env, undefined, { memoryEvents }).state, 'red');
  assert.equal(lastRecord(dir).first_call, undefined);
  // The tool ends before it writes its result file.
  const tool = fs.readFileSync(path.join(dir, 'tool/marks.js'), 'utf8');
  assert.equal(run().state, 'green');
  write(dir, 'tool/marks.js', 'process.exit(1);\n');
  assert.equal(run().state, 'red');
  write(dir, 'tool/marks.js', tool);
  assert.equal(run().state, 'green');
  file('good.js', ['pass five', 'pass six', 'wait']);
  assert.equal(run(undefined, {}, undefined, { minuteMs: 300 }).state, 'red');
  // A first call that died is none.
  const dead = fixRepo({ ...OLD_RED, 'good.js': ['pass five', 'wait'] });
  assert.equal(dead.run(undefined, {}, undefined, { minuteMs: 300 }).state, 'red');
  assert.equal(lastRecord(dead.dir).first_call, undefined);
});

test('run targeted --failed: with no log and in every other workflow, nothing changes', () => {
  for (const options of [{ log: null }, { workflow: 'resolve-conflicts' }, { workflow: 'implement-plan' }]) {
    const { dir, run } = fixRepo(OLD_RED, options);
    const plain = run([]);
    const got = run();
    assert.deepEqual([got.state, got.lines.at(-1)], ['red', plain.lines.at(-1)], got.out);
    assert.equal(lastRecord(dir).first_call, undefined);
  }
  const bare = fixRepo(OLD_RED);
  assert.equal(bare.run([]).state, 'red');
  assert.equal(bare.run(['../x.js']).status, 2);
  assert.equal(bare.run(undefined, {}, ['--start']).status, 2);
});

test('run targeted --failed: with a tool that names no file, the log and the lock find the test', () => {
  // The names of a test: two is in old.js, and one in named.js.
  const env = { FAKE_NOFILE: '1' };
  const state = (before, options) => fixRepo(before, options).run(undefined, env).state;
  assert.equal(state(OLD_RED, { log: 'FAIL one' }), 'green');
  assert.equal(state(OLD_RED, { log: 'FAIL two' }), 'red');
  assert.equal(state(OLD_RED, { log: 'FAIL one', locked: ['old.js'] }), 'red');
  const { run, file } = fixRepo(OLD_RED, { log: 'FAIL one' });
  assert.equal(run(undefined, env).state, 'green');
  file('good.js', ['fail five', 'pass six']);
  assert.equal(run(undefined, env).state, 'red');
});

test('run targeted --failed: a run in which every test was skipped before the fix is not run', () => {
  const { run } = fixRepo({ 'a.js': ['skip one', 'skip two'] });
  assert.match(run().lines.at(-1), /: not run, 2 tests skipped before the fix too\.$/);
});

// PACKED is MARKS for test files that need packages: each test of a file with a line "need <name>"
// fails with "no package <name>" while node_modules lacks it.
const PACKED = MARKS.replace('const stop =', `const lost = {};
for (const [file, word, name] of lines) if (word === 'need' && !fs.existsSync('node_modules/' + name)) lost[file] = name;
const stop =`)
  .replace("lines.filter((one) => one[2])", "lines.filter((one) => one[2] && one[1] !== 'need')")
  .replace("state === 'fail' ? '<failure message=\"x\"/>'",
    "lost[file] ? '<failure message=\"no package ' + lost[file] + '\"/>'\n    : state === 'fail' ? '<failure message=\"the sum is wrong\"/>'")
  .replace("one[1] === 'fail') ?", "one[1] === 'fail') || Object.keys(lost).length ?");
// INSTALLER is an install command that writes a file in node_modules for each word of packages.txt.
// It needs the ignored file .env.local. As a Python environment does, node_modules keeps the
// folder that it was made for, and an install changes the packages there. It adds its folder to the
// file FAKE_INSTALLED, and packages.txt can make it fail or wait.
const INSTALLER = `const fs = require('fs');
fs.readFileSync('.env.local');
fs.appendFileSync(process.env.FAKE_INSTALLED, process.cwd() + '\\n');
const words = fs.readFileSync('packages.txt', 'utf8').split(/\\s+/).filter(Boolean);
if (words.includes('broken')) process.exit(3);
if (words.includes('slow')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10000);
const venv = process.env.VIRTUAL_ENV;
if (venv) {
  fs.mkdirSync(venv + '/bin', { recursive: true });
  fs.writeFileSync(venv + '/packages', words.join(' '));
  fs.writeFileSync(venv + '/bin/marks', '#!/bin/sh\\necho "$0" >> "$FAKE_FOUND"\\nexec node tool/marks.js "$@"\\n', { mode: 0o755 });
}
const home = fs.existsSync('node_modules/.home') ? fs.readFileSync('node_modules/.home', 'utf8') : process.cwd();
fs.rmSync(home + '/node_modules', { recursive: true, force: true });
fs.mkdirSync(home + '/node_modules');
fs.writeFileSync(home + '/node_modules/.home', home);
for (const word of words) fs.writeFileSync(home + '/node_modules/' + word, word);
`;

// packRepo returns { dir, start, run, commit } of a checkout in a session of Build whose start commit
// has the test files before, each by its name below tests/, and the packages of then, and whose
// next commit has the packages now and the test files after. run calls run targeted with the
// arguments, and returns the call with installs, the folders of its installs, and log, the output
// and the result files of its record. With install '', the run has no qory.install.
function packRepo(before, { then = 'old kept', now = 'kept', after = {}, install = 'node tool/install.js',
  command = 'node tool/marks.js' } = {}) {
  const dir = checkout(PLAN({ targeted: `| targeted | \`${command}\` | \`**\` | ` +
    '`out/junit.xml` | junit | none | repository: `package.json` |' }));
  const under = (files) => Object.fromEntries(Object.entries(files).map(([name, text]) =>
    [`tests/${name}`, `${text.join('\n')}\n`]));
  const start = commitFiles(dir, 'start', { 'tool/marks.js': PACKED, 'tool/install.js': INSTALLER,
    '.gitignore': '.qory/\nout/\nnode_modules/\n.venv/\n.env.local\n', 'packages.txt': `${then}\n`, ...under(before) });
  write(dir, '.env.local', 'A=1\n');
  const commit = (files) => commitFiles(dir, 'change', files);
  commit({ 'packages.txt': `${now}\n`, 'src/b.js': 'exports.b = 1;\n', ...under(after) });
  ledgerAt(dir, start);
  const home = fs.mkdtempSync(path.join(tmp, 'pack-home-'));
  const plugin = composed.runHome(home, { workflow: { name: 'implement-plan' }, install,
    start_artifacts: path.join(dir, '.qory/artifacts'), start_commits: [{ path: dir, commit: start }] });
  const installed = path.join(home, 'installed');
  const read = () => (fs.existsSync(installed) ? fs.readFileSync(installed, 'utf8').split('\n').filter(Boolean) : []);
  const env = { QORY_RUN_ID: 'run_1', FAKE_RAN: path.join(home, 'ran'), FAKE_INSTALLED: installed,
    HOME: fs.mkdtempSync(path.join(tmp, 'pack-user-')) };
  const run = (argv, more = {}) => {
    const had = read().length;
    const got = call(dir, ['run', ...argv, '--inputs', path.join(home, 'inputs.json')], { plugin, ...more, env: { ...env, ...more.env } });
    assert.deepEqual(startCopies(), []);
    const record = records(dir).filter((one) => one.verb === 'run').pop();
    const folder = path.join(dir, '.qory/artifacts/.reports/runs');
    return { ...got, record, installs: read().slice(had),
      log: (record.result_files || []).map((name) => fs.readFileSync(path.join(folder, name), 'utf8')).join('\n') };
  };
  return { dir, start, run, commit: (files) => commit(under(files)) };
}

// everyFile returns the SHA-256 of each file of dir by its path, without the artifacts of the run
// and the index of git, which git status writes again.
function everyFile(dir) {
  return Object.fromEntries(fs.readdirSync(dir, { recursive: true }).sort()
    .filter((one) => !one.startsWith('.qory') && one !== '.git/index' && fs.lstatSync(path.join(dir, one)).isFile())
    .map((one) => [one, require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(dir, one))).digest('hex')]));
}
const AFTER_INSTALL = / on the start commit [0-9a-f]{12} after its install: /;

test('run targeted --start: after a removed package, the packages of the start commit tell the test ' +
  'that the work broke from the one that was red before', () => {
  // Catches: both files fail in the copy for the package that the work removed, so the start commit
  // seems to have the failure of the first, and hides that of the second.
  const before = { 'old.js': ['need old', 'pass one'], 'sum.js': ['need old', 'fail two'] };
  const { dir, run, commit } = packRepo(before);
  const at = (name, ...more) => run(['targeted', `tests/${name}`, ...more]);
  // Without the repair, neither fails at the start as it does now.
  for (const name of ['old.js', 'sum.js']) {
    const got = at(name);
    assert.match(got.lines.at(-1), /: red, 1 test\.$/);
    assert.match(got.log, /no package old/);
  }
  const files = everyFile(dir);
  const [old, sum] = [at('old.js', '--start'), at('sum.js', '--start')];
  assert.match(old.lines.at(-1), AFTER_INSTALL);
  assert.match(old.lines.at(-1), /: green, 1 test\.$/);
  assert.match(sum.lines.at(-1), AFTER_INSTALL);
  assert.match(sum.lines.at(-1), /: red, 1 test\.$/);
  assert.match(sum.log, /the sum is wrong/);
  assert.doesNotMatch(sum.log, /no package/);
  assert.deepEqual(everyFile(dir), files);
  // With the repair, the first is green, and the second fails as at the start.
  commit({ 'old.js': ['need kept', 'pass one'], 'sum.js': ['need kept', 'fail two'] });
  assert.match(at('old.js').lines.at(-1), /: green, 1 test\.$/);
  const now = at('sum.js');
  assert.match(now.lines.at(-1), /: red, 1 test\.$/);
  assert.equal(now.log, at('sum.js', '--start').log);
});

test('run targeted: the install in the copy follows a variable and a PATH entry of the checkout there', () => {
  // Catches: an install for the start commit that changes the packages of the checkout through a
  // variable, and a second try that does not find the tool that the install put there.
  const { dir, run } = packRepo({ 'old.js': ['need old', 'pass one'], 'a.js': ['need old', 'pass two', 'skip three'] },
    { command: 'marks', after: { 'a.js': ['need kept', 'pass two', 'skip three'] } });
  const top = fs.realpathSync(dir);
  const found = path.join(fs.mkdtempSync(path.join(tmp, 'found-')), 'found');
  const env = { VIRTUAL_ENV: `${top}/.venv`, PATH: `${top}/.venv/bin:${process.env.PATH}`, FAKE_FOUND: found };
  assert.match(run(['targeted', 'tests/old.js'], { env }).lines.at(-1), /: red, 1 test\.$/);
  // Each run in the checkout writes its result file.
  const all = () => ({ ...everyFile(dir), 'out/junit.xml': null });
  const files = all();
  assert.equal(fs.readFileSync(path.join(dir, '.venv/packages'), 'utf8'), 'kept');
  for (const [argv, line] of [[['targeted', 'tests/old.js', '--start'], /after its install: green, 1 test\.$/],
    [['targeted', 'tests/a.js'], /: green, 2 tests, 1 skipped as before\.$/]]) {
    const got = run(argv, { env });
    assert.match(got.lines.at(-1), line, got.out);
    const last = fs.readFileSync(found, 'utf8').trim().split('\n').pop();
    assert.ok(last.endsWith('/.venv/bin/marks') && !last.startsWith(`${top}/`), last);
    assert.deepEqual(all(), files);
  }
});

test('run targeted: a skipped test compares with the start commit and its packages', () => {
  // Catches: skipped tests that nothing explains, because the base cannot run with the packages of
  // the work.
  const { dir, run } = packRepo({ 'a.js': ['need old', 'pass one', 'skip two'] },
    { after: { 'a.js': ['need kept', 'pass one', 'skip two'] } });
  const got = run(['targeted', 'tests/a.js']);
  assert.match(got.lines.at(-1), /: green, 2 tests, 1 skipped as before\.$/, got.out);
  assert.equal(got.installs.length, 2);
  assert.equal(got.record.start_install.exit, 0);
  // The next call takes the answer of the record.
  assert.deepEqual(run(['targeted', 'tests/a.js']).installs, []);
  assert.ok(fs.existsSync(path.join(dir, 'node_modules/kept')));
});

test('run on the start commit: a green first try, lint, types and build install nothing', () => {
  const { dir, run } = packRepo({ 'a.js': ['need kept', 'pass one', 'skip two'], 'b.js': ['pass three'] });
  assert.deepEqual(run(['targeted', 'tests/a.js']).installs, [fs.realpathSync(dir)]);
  const got = run(['targeted', 'tests/b.js', '--start']);
  assert.match(got.lines.at(-1), /^Ran targeted on the start commit [0-9a-f]{12}: green, 1 test\.$/);
  assert.deepEqual(got.installs, []);
  const inputs = (kinds) => inputsFile({ qory: { harness_extensions: {}, commands: kinds } });
  for (const kind of ['lint', 'types', 'build']) {
    const ran = call(dir, ['run', kind, '--start', '--inputs', inputs({ [kind]: 'exit 1' })]);
    assert.match(ran.lines.at(-1), /on the start commit [0-9a-f]{12}: red\.$/);
    assert.equal(lastRecord(dir).start_install, undefined);
  }
});

test('run targeted --start: the install is that of the run, and with none all stays as before', () => {
  // The checkout has another install command, which never runs.
  const { dir, run } = packRepo({ 'old.js': ['need old', 'pass one'] }, { install: '' });
  write(dir, 'qory.yaml', 'harness: {}\ncommands:\n  install: node tool/install.js\n');
  commitFiles(dir, 'settings', {});
  const got = run(['targeted', 'tests/old.js', '--start']);
  assert.match(got.lines.at(-1), /^Ran targeted on the start commit [0-9a-f]{12}: red, 1 test\.$/);
  assert.deepEqual([got.installs, got.record.start_install], [[], undefined]);
});

test('run targeted: an install on the start commit that fails or runs out of time gives no answer', () => {
  // Catches: a test that is excused because the start commit seems to fail in the same way.
  for (const [then, minuteMs, why] of [['old broken', undefined, /It exited 3\. Its output is in \.reports\/runs\//],
    ['old slow', 500, /It ran until the time limit of the check\./]]) {
    const { dir, run } = packRepo({ 'old.js': ['need old', 'pass one'], 'skips.js': ['need old', 'skip two'] },
      { then, after: { 'skips.js': ['need kept', 'skip two'] } });
    const got = run(['targeted', 'tests/old.js', '--start'], { minuteMs });
    assert.equal(got.status, 1, got.out);
    assert.match(got.lines.at(-1), /: red\. The start commit gave no answer\.$/);
    assert.equal(got.lines[0], 'Take the change as the cause of the red test: the start commit gave no answer.');
    assert.match(got.out, why);
    assert.doesNotMatch(got.out, /tests failed/);
    // A report can explain the skip, as for each comparison with no answer. The second call has
    // that from the record, and installs nothing in a step.
    const ledger = path.join(dir, '.qory/artifacts/.reports/build-ledger.json');
    fs.writeFileSync(ledger, fs.readFileSync(ledger, 'utf8').replace('"failed"', '"running"'));
    for (const count of [1, 0]) {
      const skip = run(['targeted', 'tests/skips.js'], { minuteMs });
      assert.match(skip.lines.at(-1), /: red, 1 test\.$/, skip.out);
      assert.deepEqual(skip.lines.slice(0, 3), UNCOMPARED(1, ['tests/skips.js']), skip.out);
      assert.equal(skip.installs.length, count);
    }
  }
});

test('run targeted --start: a test file that the start commit lacks has no answer there', () => {
  const { run } = packRepo({ 'a.js': ['pass one'] }, { after: { 'new.js': ['fail two'] } });
  const got = run(['targeted', 'tests/new.js', '--start']);
  assert.equal(got.status, 1, got.out);
  assert.match(got.out, /It has no "tests\/new\.js"\./);
  assert.match(got.lines.at(-1), /: red\. The start commit gave no answer\.$/);
});

test('run targeted: a test that the work skips, adds as skipped or renames stays red', () => {
  // Catches: a pass for a test that the work itself skipped.
  const { dir, run } = skipRepo({ 'a.js': ['pass one', 'skip two'], 'b.js': ['skip old'],
    'd.js': ['skip twin'] }, { 'a.js': ['skip one', 'skip two'], 'b.js': ['skip new'],
    'c.js': ['skip added'], 'd.js': ['skip twin', 'skip twin'] });
  const red = (file, first) => {
    const got = run([file]);
    assert.equal(got.status, 1, got.out);
    assert.equal(got.lines[0], first);
    assert.match(got.lines.at(-1), /: red, /);
    assert.equal(lastRecord(dir).state, 'red');
    return got;
  };
  const one = 'Remove the skip from the skipped test, or end the step as failed.';
  const mixed = red('tests/a.js', one);
  assert.ok(mixed.lines.includes('Name this file in your report: 1 test is skipped, as on ' +
    'the start commit.'), mixed.out);
  red('tests/b.js', one);
  // The start commit has no such file, so no second run starts.
  assert.equal(red('tests/c.js', one).ran.length, 1);
  // One skipped test of a name covers one test, not two.
  red('tests/d.js', one);
});

test('run targeted: a skipped test is red when the start commit gives no sure answer', () => {
  const old = { 'a.js': ['pass one', 'skip two'] };
  const first = 'Remove the skip from the skipped test, or end the step as failed.';
  const red = (repo, fix = first, options = undefined, paths = ['tests/a.js']) => {
    const got = repo.run(paths, options);
    assert.deepEqual([got.status, got.lines[0]], [1, fix], got.out);
    return got;
  };
  // Where the run on the start commit gave no answer, the finding orders no removal of a skip
  // that may be old.
  const other = 'Remove each skip that the work added, or end the step as failed.';
  // A tool that stops early skips tests that no one marked, with no failed test.
  red(skipRepo({ 'a.js': ['pass one', 'pass two', 'stop'] }, old), other);
  const failed = red(skipRepo({ 'a.js': ['fail one', 'skip two'] }, old), other);
  assert.equal(failed.lines[1], '  1 skipped test could not be compared with the start commit: the ' +
    'run there was not green. A skipped test is red.');
  // The time runs out during the run on the start commit.
  const slow = skipRepo({ 'a.js': ['skip two', 'wait'], 'b.js': ['pass three'] }, old);
  const late = '1 skipped test could not be compared with the start commit.';
  red(slow, `Give run targeted fewer files: ${late}`, { minuteMs: 1000 }, ['tests/a.js', 'tests/b.js']);
  red(slow, `Make the targeted command faster: ${late}`, { minuteMs: 1000 });
  // With no start commit in the build ledger, no second run starts.
  const lost = skipRepo(old);
  fs.rmSync(path.join(lost.dir, '.qory/artifacts/.reports/build-ledger.json'));
  assert.equal(red(lost).ran.length, 1);
  // The step checks writes new checks: a skipped one is never right.
  const checks = skipRepo(old);
  const ledger = path.join(checks.dir, '.qory/artifacts/.reports/build-ledger.json');
  const data = JSON.parse(fs.readFileSync(ledger, 'utf8'));
  data.steps.push({ ...data.steps[0], id: 'checks', kind: 'checks', state: 'running' });
  fs.writeFileSync(ledger, JSON.stringify(data));
  assert.equal(red(checks).ran.length, 1);
});

// building makes the row of the build ledger of repo the running step of a session, and returns
// repo.
const building = (repo) => {
  const ledger = path.join(repo.dir, '.qory/artifacts/.reports/build-ledger.json');
  const data = JSON.parse(fs.readFileSync(ledger, 'utf8'));
  data.steps = data.steps.map(({ ended_at: ended, ...row }) => ({ ...row, state: 'running' }));
  fs.writeFileSync(ledger, JSON.stringify(data));
  return repo;
};
// UNCOMPARED returns the lines of the finding of a step of Build on count skipped tests of files
// that could not be compared.
const UNCOMPARED = (count, files) => ['Remove each skip that the work added, and give each other ' +
  'file with its reason in your report.', `  ${count === 1 ? '1 skipped test' :
  `${count} skipped tests`} could not be compared with the start commit:`,
...files.map((file) => `  "${file}"`)];

test('run targeted: a step of Build tries a comparison with no answer once', async () => {
  // Catches: a run on the start commit that does not finish and starts again with each call, and
  // a finding that asks to remove a skip of another person.
  const uncompared = (repo, paths, count, files, ran, options) => {
    const got = repo.run(paths, options);
    const lines = UNCOMPARED(count, files);
    assert.deepEqual([got.status, got.lines.slice(0, lines.length)], [1, lines], got.out);
    assert.match(got.lines.at(-1), /: red, /);
    assert.equal(got.ran.length, ran, got.out);
  };
  // The time runs out on the start commit: no other run starts there, for any file.
  const files = () => skipRepo({ 'a.js': ['skip two', 'wait'], 'b.js': ['skip three', 'skip four'] },
    { 'a.js': ['pass one', 'skip two'] });
  const slow = building(files());
  uncompared(slow, ['tests/a.js'], 1, ['tests/a.js'], 2, { minuteMs: 1000 });
  uncompared(slow, ['tests/a.js'], 1, ['tests/a.js'], 1);
  uncompared(slow, ['tests/a.js', 'tests/b.js'], 3, ['tests/a.js', 'tests/b.js'], 1);
  // The time runs out for the first row of the call: the second row starts no run there.
  const rows = building(files());
  const plan = path.join(rows.dir, '.qory/artifacts/build-plan/main/v1/build-plan.md');
  const [row] = fs.readFileSync(plan, 'utf8').match(/^\| targeted .*$/m);
  fs.writeFileSync(plan, fs.readFileSync(plan, 'utf8').replace(row, ['a', 'b'].map((name) =>
    row.replace('`**`', `\`tests/${name}.js\``)).join('\n')));
  assert.equal(rows.run(['tests/a.js', 'tests/b.js'], { minuteMs: 1000 }).ran.length, 3);
  assert.equal(lastRecord(rows.dir).start_skips.length, 1);
  // A session with no running step cannot explain a skip: each call compares again.
  const free = files();
  for (const again of [1, 2]) {
    const got = free.run(['tests/a.js'], { minuteMs: 1000 });
    assert.deepEqual([got.status, got.ran.length, got.lines[0]], [1, 2, 'Make the targeted ' +
      'command faster: 1 skipped test could not be compared with the start commit.'], again);
  }
  assert.equal(free.run(['tests/b.js']).status, 0);
  // A red run on the start commit did finish: only the same command does not run again.
  const red = building(skipRepo({ 'a.js': ['fail one', 'skip two'], 'b.js': ['skip three'] },
    { 'a.js': ['pass one', 'skip two'] }));
  uncompared(red, ['tests/a.js'], 1, ['tests/a.js'], 2);
  uncompared(red, ['tests/a.js'], 1, ['tests/a.js'], 1);
  const other = red.run(['tests/b.js']);
  assert.deepEqual([other.status, other.ran.length], [0, 2], other.out);
  // The app of the start commit does not start: no other run starts there.
  const daemon = await standIn();
  try {
    const app = building(skipRepo({ 'a.js': ['skip two'], 'b.js': ['skip three'] }, {},
      await freePort()));
    uncompared(app, ['tests/a.js'], 1, ['tests/a.js'], 1, { env: daemon.env });
    assert.equal(lastRecord(app.dir).start_skips.length, 1);
    uncompared(app, ['tests/b.js'], 1, ['tests/b.js'], 1, { env: daemon.env });
    assert.deepEqual(lastRecord(app.dir).start_skips, []);
  } finally {
    await daemon.close();
  }
});

test('run targeted: a report excuses no skip of the work, of a new check or of a locked check', () => {
  // Catches: a way out for a test that the start commit does not skip.
  const first = 'Remove the skip from the skipped test, or end the step as failed.';
  const repo = building(skipRepo({ 'a.js': ['pass one'] }, { 'a.js': ['skip one'],
    'new.js': ['skip added'] }));
  for (const file of ['tests/a.js', 'tests/new.js']) {
    const got = repo.run([file]);
    assert.deepEqual([got.status, got.lines[0]], [1, first], got.out);
  }
  // The start commit is red for an old file of the call: a skip in a new file is still new.
  const mixed = building(skipRepo({ 'a.js': ['fail one', 'skip two'] },
    { 'a.js': ['pass one', 'skip two'], 'new.js': ['skip added'] }));
  for (const again of [1, 2]) {
    const got = mixed.run(['tests/a.js', 'tests/new.js']);
    const lines = UNCOMPARED(1, ['tests/a.js']);
    assert.equal(got.status, 1, got.out);
    assert.deepEqual([got.lines[0], got.lines.slice(2, 2 + lines.length)], [first, lines],
      `${again}: ${got.out}`);
  }
  const text = (...file) => fs.readFileSync(path.join(MODULES, ...file), 'utf8')
    .replace(/\s+/g, ' ');
  const skills = ['software-factory', 'skills'];
  assert.ok(text(...skills, 'running-checks', 'SKILL.md').includes('No reason in a report ' +
    'excuses any other skipped test: one that the start commit does not skip, one in a file ' +
    'that the result file names and the start commit does not have, or one of a locked check, ' +
    'of a probe or of a new check of the step `checks` is always red.'));
  assert.ok(text(...skills, 'running-checks', 'SKILL.md').includes('A new skip in an old file, ' +
    'or in any file when the result file names no file for the test, is listed there too: the ' +
    'review of the change finds it in the diff.'));
  assert.ok(text(...skills, 'changing-code', 'SKILL.md').includes('No reason excuses another ' +
    'skipped test.'));
  assert.ok(text(...skills, 'workflow-implement-plan', 'SKILL.md').includes('A `run targeted` ' +
    'counts as not red when each finding is that skipped tests could not be compared with the ' +
    'start commit, also beside a line "Name these files in your report", and the newest report ' +
    'of the agent has each file that they list, with the reason of its skip. A ' +
    'reason excuses no other skipped test.'));
});

// noLedger removes the build ledger of repo, as in a session with no step, and returns the
// inputs.json of a session that starts at HEAD, with members added to qory.
const noLedger = ({ dir }, members) => {
  fs.rmSync(path.join(dir, '.qory/artifacts/.reports/build-ledger.json'), { force: true });
  return inputsFile({ qory: { harness_extensions: {}, ...members,
    start_commits: [{ path: dir, commit: sh(dir, 'rev-parse', 'HEAD') }] } });
};
const branchBase = (dir, commit) => ({ commit, tree: sh(dir, 'rev-parse', `${commit}^{tree}`) });

test('run targeted: with no build ledger, the skipped tests compare with where the branch left its base', () => {
  // Catches: old skips that make each run red in a session with no step, such as
  // fix-failed-checks, and a skip of an earlier session of the work that counts as old, as the
  // commit where this session starts has it.
  const repo = skipRepo({ 'a.js': ['skip one'], 'b.js': ['pass two'] }, { 'b.js': ['skip two'] });
  const inputs = noLedger(repo, { branch_base: branchBase(repo.dir, repo.start) });
  const old = repo.run(['tests/a.js'], { inputs });
  assert.equal(old.status, 0, old.out);
  assert.match(old.lines.at(-1), /: not run, 1 test skipped on the start commit too\.$/);
  const both = repo.run(['tests/a.js', 'tests/b.js'], { inputs });
  assert.deepEqual([both.status, both.lines[0]], [1, 'Remove the skip from the skipped test, or ' +
    'end the step as failed.'], both.out);
  // With no branch_base, and with one that the checkout lacks, each skipped test is red.
  for (const members of [{}, { branch_base: { commit: 'a'.repeat(40), tree: 'a'.repeat(40) } }]) {
    const none = repo.run(['tests/a.js'], { inputs: noLedger(repo, members) });
    assert.deepEqual([none.status, none.ran.length], [1, 1], none.out);
  }
});

test('run targeted: in a merge of the base, a skip of the base is old, and one of the branch or the merge is not', () => {
  const repo = skipRepo({ 'a.js': ['pass one'], 'b.js': ['pass two'], 'c.js': ['pass three'],
    'conflict.txt': ['same'] });
  const { dir } = repo;
  const root = sh(dir, 'rev-parse', 'HEAD');
  const tip = commitFiles(dir, 'base', { 'tests/a.js': 'skip one\n', 'tests/conflict.txt': 'main\n' });
  const draft = commitOn(dir, [root], root, { 'tests/b.js': 'skip two\n', 'tests/conflict.txt': 'draft\n' });
  const inputs = noLedger(repo, { branch_base: branchBase(dir, root), merge_start: mergeStart(dir, draft, tip) });
  // The merge is in progress, as qory leaves it, and the conflict is resolved.
  assert.equal(childProcess.spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c',
    'user.email=t@example.com', 'merge', '-q', tip]).status, 1);
  write(dir, 'tests/conflict.txt', 'both\n');
  const base = repo.run(['tests/a.js', 'tests/c.js'], { inputs });
  assert.equal(base.status, 0, base.out);
  assert.match(base.lines.at(-1), /: green, 2 tests, 1 skipped as before\.$/);
  assert.equal(lastRecord(dir).start_skips[0].commit, tip);
  assert.equal(repo.run(['tests/b.js'], { inputs }).status, 1);
  write(dir, 'tests/c.js', 'skip three\n');
  assert.equal(repo.run(['tests/c.js'], { inputs }).status, 1);
});

test('run targeted: after a merge of the base between two sessions, a skip of the base is old, and one of the work is not', () => {
  // Catches: a skip that the base brought in after the first step, red with "Remove the skip".
  for (const conflict of [false, true]) {
    const repo = skipRepo({ 'a.js': ['pass one'], 'b.js': ['pass two'], 'conflict.txt': ['same'] });
    const { dir, start } = repo;
    const tip = commitOn(dir, [start], start, { 'tests/a.js': 'skip one\n', 'tests/conflict.txt': 'main\n' });
    const work = { 'tests/b.js': 'skip two\n', 'tests/conflict.txt': 'draft\n' };
    const draft = commitOn(dir, [start], start, work);
    const merged = mergeStart(dir, draft, tip);
    commitOn(dir, [draft, tip], tip, work);
    // After a merge with no conflict, qory writes the head of the base as branch_base.
    const inputs = noLedger(repo, conflict
      ? { branch_base: branchBase(dir, start), merge_start: merged } : { branch_base: branchBase(dir, tip) });
    ledgerAt(dir, start);
    const old = repo.run(['tests/a.js'], { inputs });
    assert.equal(old.status, 0, old.out);
    assert.equal(lastRecord(dir).start_skips[0].commit, tip);
    const own = repo.run(['tests/b.js'], { inputs });
    assert.deepEqual([own.status, own.lines[0]], [1, 'Remove the skip from the skipped test, or end ' +
      'the step as failed.'], own.out);
  }
  // With no newer base, the start commit of the build ledger counts.
  const repo = skipRepo({ 'a.js': ['pass one'] }, { 'a.js': ['skip one'] });
  const head = sh(repo.dir, 'rev-parse', 'HEAD');
  const inputs = noLedger(repo, { branch_base: branchBase(repo.dir, repo.start) });
  ledgerAt(repo.dir, head);
  assert.equal(repo.run(['tests/a.js'], { inputs }).status, 0);
});

test('run targeted: with no file in the result file, every path runs on the start commit', () => {
  const { run } = skipRepo({ 'a.js': ['pass one'], 'b.js': ['skip two'] }, { 'c.js': ['pass three'] });
  const got = run(['tests/a.js', 'tests/b.js', 'tests/c.js'], { env: { FAKE_NOFILE: '1' } });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Name this test in your report: 1 test is skipped, as ' +
    'on the start commit.', '  "two"']);
  assert.deepEqual(got.ran.map((one) => one[1].length), [3, 2]);
});

test('run targeted: a failed test beside a test that was skipped before runs once more alone', () => {
  const { run } = skipRepo({ 'a.js': ['skip one'], 'b.js': ['pass two'] }, { 'b.js': ['fail two'] });
  const got = run(['tests/a.js', 'tests/b.js']);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.ran.map((one) => one[1]), [['tests/a.js', 'tests/b.js'], ['tests/b.js'],
    ['tests/a.js']]);
  assert.deepEqual(got.lines.slice(0, 2), ['Fix the failed tests of one file, then run targeted ' +
    'again.', '  The tests of "tests/b.js" failed again when run alone.']);
  assert.match(got.lines.at(-1), /: red, 2 tests, 1 skipped as before\.$/);
});

// TEST is the test command that the qory.yaml of a checkout sets: it exits 2 with FAKE_LINT.
const TEST = { test: 'node tool/lint.js' };

test('run targeted: on the fast track, it runs the test command of qory.yaml once, ' +
  'with no path', () => {
  const dir = checkout(null);
  const inputs = proposed(dir, proposalText(FAST_TRACK, COMMAND_ROWS), { commands: TEST });
  const got = call(dir, ['run', 'targeted', '--inputs', inputs]);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /^Ran targeted on [0-9a-f]{12}: green\.$/);
  const record = lastRecord(dir);
  assert.deepEqual([record.kind, record.command, record.build_plan, record.paths,
    record.limit_minutes, record.counts], ['targeted', 'node tool/lint.js', null, [], 60, null]);
  // With qory.fetch in the home, the first run fetches once, in the checkout.
  const home = fetchHome(JSON.parse(fs.readFileSync(inputs, 'utf8')));
  for (let at = 0; at < 2; at += 1) {
    const ran = call(dir, ['run', 'targeted', '--inputs', home.inputs], { plugin: home.plugin,
      env: home.env });
    assert.equal(ran.status, 0, ran.out);
  }
  assert.equal(fs.readFileSync(home.fetched, 'utf8'), `${fs.realpathSync(dir)}\n`);
  assert.deepEqual(records(dir).filter((one) => one.verb === 'fetch')
    .map((one) => [one.before, one.state]), [['run targeted', 'green']]);
  // Its exit status is the result, and no line points at a plan.
  const red = call(dir, ['run', 'targeted', '--inputs', inputs], { env: { FAKE_LINT: '1' } });
  assert.equal(red.status, 0, red.out);
  assert.equal(red.lines[0], 'Fix what the test command reports, then run targeted again.');
  assert.doesNotMatch(red.out, /build plan|proposal/);
  // A test that fails in the first run alone stays red: a rerun, with its path, would pass it.
  const once = proposed(dir, proposalText(FAST_TRACK, COMMAND_ROWS),
    { commands: { test: 'node tool/runner.js' } });
  const alone = call(dir, ['run', 'targeted', '--inputs', once],
    { env: { FAKE_MODE: 'once', FAKE_COUNT: path.join(dir, 'out/once') } });
  assert.equal(alone.status, 0, alone.out);
  assert.deepEqual(lastRecord(dir).reruns, []);
  const missing = proposed(dir, proposalText(FAST_TRACK, COMMAND_ROWS),
    { commands: { test: 'no-such-tool-of-the-test' } });
  assert.equal(call(dir, ['run', 'targeted', '--inputs', missing]).lines[0],
    'Install the tool that the test command needs.');
  // With no test command in qory.yaml, it runs nothing.
  const none = call(dir, ['run', 'targeted', '--inputs', proposed(dir,
    proposalText(FAST_TRACK, COMMAND_ROWS))]);
  assert.equal(none.status, 0, none.out);
  assert.match(none.lines.at(-1),
    /^Ran no targeted command on [0-9a-f]{12}: qory\.yaml sets no test command\.$/);
});

// Catches a fix of a failed check on a work item that started at Verify, with no build plan:
// run must still run the commands of qory.yaml.
test('run: with no build plan, targeted runs the test command of qory.yaml, and lint its ' +
  'lint command', () => {
  const dir = checkout(null);
  const inputs = (commands) => inputsFile({ qory: { harness_extensions: {}, commands,
    start_artifacts: planless() } });
  const got = call(dir, ['run', 'targeted', '--inputs', inputs(TEST)]);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /^Ran targeted on [0-9a-f]{12}: green\.$/);
  const record = lastRecord(dir);
  assert.deepEqual([record.command, record.build_plan, record.paths],
    ['node tool/lint.js', null, []]);
  const red = call(dir, ['run', 'targeted', '--inputs', inputs(TEST)],
    { env: { FAKE_LINT: '1' } });
  assert.equal(red.status, 0, red.out);
  // A path changes nothing: the test command covers it.
  const path = call(dir, ['run', 'targeted', 'tests/a.test.js', '--inputs', inputs(TEST)]);
  assert.equal(path.status, 0, path.out);
  assert.equal(lastRecord(dir).command, 'node tool/lint.js');
  const lint = call(dir, ['run', 'lint', '--inputs', inputs(LINT)]);
  assert.equal(lint.status, 0, lint.out);
  assert.match(lint.lines.at(-1), /^Ran lint on [0-9a-f]{12}: green\.$/);
  assert.equal(call(dir, ['run', 'lint', '--inputs', inputs(LINT)],
    { env: { FAKE_LINT: '1' } }).status, 0);
});

// On the fast track, a targeted row of the proposal runs the locked checks by their paths, and
// with no path the test command of qory.yaml still runs (1333).
test('run targeted: on the fast track, a path runs with the targeted row of the proposal', () => {
  const dir = checkout(null);
  const row = (result) => '| targeted | `node tool/lint.js {path}` | `tests/**` | ' +
    `${result} | junit | none | repository: package.json:13 |`;
  const inputs = proposed(dir, proposalText(FAST_TRACK, [...COMMAND_ROWS,
    row('`out/junit.xml`')]), { commands: TEST });
  const whole = call(dir, ['run', 'targeted', '--inputs', inputs]);
  assert.equal(whole.status, 0, whole.out);
  assert.equal(lastRecord(dir).command, 'node tool/lint.js');
  // The tool writes no Result file, so the check is red, and its finding names the proposal,
  // where the row is.
  const one = call(dir, ['run', 'targeted', 'tests/a.test.js', '--inputs', inputs]);
  assert.equal(one.status, 1, one.out);
  assert.deepEqual([lastRecord(dir).command, lastRecord(dir).paths],
    ['node tool/lint.js tests/a.test.js', ['tests/a.test.js']]);
  assert.equal(one.lines[0], 'Make the targeted command write its results to its Result ' +
    'file, as proposal.md states.');
  // --row takes that row too, with no path.
  const byRow = call(dir, ['run', 'targeted', '--row', '1', '--inputs', inputs]);
  assert.equal(byRow.status, 1, byRow.out);
  assert.deepEqual([lastRecord(dir).command, lastRecord(dir).row, lastRecord(dir).limit_minutes],
    ['node tool/lint.js', 1, 5]);
  const bare = call(dir, ['run', 'targeted', 'tests/a.test.js', '--inputs', proposed(dir,
    proposalText(FAST_TRACK, [...COMMAND_ROWS, row('none')]), { commands: TEST })]);
  assert.equal(bare.lines[0], 'Set the Result file of targeted in the proposal to a path in ' +
    'the checkout, then push it.');
});

// secondTool returns { dir, run, ran } of a session whose checkout has a project's test command
// for one test tool and tests/page.spec.ts of another one, whose rows only the composed module
// playwright has. npx there writes the result file of its command, red for a file with FAIL. track
// is that of the run: with fast-track the proposal has rows as targeted rows, with standard the
// build plan has them, and with none there is no plan. more has check-commands.json of further
// modules, and picks the check_commands of qory.yaml.
const secondRow = (tests) => `| targeted | \`node tool/marks.js {path}\` | ${tests} | ` +
  '`out/junit.xml` | junit | none | repository: `package.json` |';
function secondTool({ workflow = 'fix-failed-checks', track = 'fast-track', rows = [], more = {},
  picks } = {}) {
  const dir = checkout(track === 'standard' ? PLAN({ targeted: rows.join('\n') }) : null);
  const start = commitFiles(dir, 'start', { '.gitignore': '.qory/\nout/\nnode_modules/\n',
    'package-lock.json': '{}\n', 'tool/marks.js': MARKS, 'tests/unit.test.ts': 'pass one\n',
    'tests/page.spec.ts': 'pass page\n', 'tests/other.rb': 'pass ruby\n',
    'tool/npx.js': `const fs = require('fs');
const files = process.argv.slice(2).filter((one) => one.startsWith('tests/'));
fs.appendFileSync(process.env.FAKE_RAN, JSON.stringify([process.cwd(), files]) + '\\n');
const red = (file) => fs.readFileSync(file, 'utf8').includes('FAIL');
const out = process.env.PLAYWRIGHT_JUNIT_OUTPUT_FILE;
fs.mkdirSync(require('path').dirname(out), { recursive: true });
fs.writeFileSync(out, '<testsuite>' + files.map((file) => '<testcase name="page" classname="' +
  file + '">' + (red(file) ? '<failure message="x"/>' : '') + '</testcase>').join('') + '</testsuite>');
process.exit(files.some(red) ? 1 : 0);
` });
  const store = snapshot(dir);
  if (track === 'fast-track') {
    approvedProposal(store, proposalText(FAST_TRACK, [...COMMAND_ROWS, ...rows]));
  }
  const home = fs.mkdtempSync(path.join(tmp, 'second-home-'));
  const plugin = composed.runHome(home, { workflow: { name: workflow }, start_artifacts: store,
    start_commits: [{ path: dir, commit: start }], commands: TEST,
    harness_extensions: picks ? { 'software-factory': { check_commands: picks } } : {} });
  for (const [name, row] of Object.entries(more)) {
    write(home, `modules/${name}/check-commands.json`, JSON.stringify([row]));
  }
  const inputs = path.join(home, 'inputs.json');
  const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  if (track === 'fast-track') fs.writeFileSync(inputs, JSON.stringify({ track, ...data }));
  write(home, 'bin/qory', `#!/bin/sh\necho '${store}'\n`);
  write(home, 'bin/npx', '#!/bin/sh\nexec node tool/npx.js "$@"\n');
  for (const name of ['qory', 'npx']) fs.chmodSync(path.join(home, 'bin', name), 0o755);
  const ranFile = path.join(home, 'ran');
  const run = (...argv) => call(dir, ['run', 'targeted', ...argv, '--inputs', inputs], { plugin,
    env: { QORY_RUN_ID: 'run_1', QORY_RUN_REPOSITORIES: 'web', FAKE_RAN: ranFile,
      PATH: `${path.join(home, 'bin')}:${process.env.PATH}` } });
  const ran = () => (fs.existsSync(ranFile) ? fs.readFileSync(ranFile, 'utf8').trim().split('\n')
    .map((line) => JSON.parse(line)[1]) : []);
  return { dir, run, ran };
}

test('run targeted: in fix-failed-checks, a file of a second test tool runs with the row of its module', () => {
  // Catches: a failed browser test of the forge that the run says it cannot run, because the
  // proposal has a row only for the test of its criterion.
  const spec = JSON.parse(fs.readFileSync(path.join(composed.folderOf('playwright'),
    'check-commands.json'), 'utf8')).find((row) => row.when.includes('package-lock.json'));
  const filled = spec.command.replace('{path}', 'tests/page.spec.ts');
  for (const [track, rows] of [['fast-track', [secondRow('`tests/unit.test.ts`')]],
    ['fast-track', []], ['standard', [secondRow('`tests/unit.test.ts`')]], ['none', []]]) {
    const { dir, run, ran } = secondTool({ track, rows });
    const green = run('tests/page.spec.ts');
    assert.equal(green.status, 0, green.out);
    assert.match(green.lines.at(-1), /^Ran targeted on [0-9a-f]{12}: green, 1 test\.$/);
    const record = lastRecord(dir);
    assert.deepEqual([record.command, record.result_file, record.format, record.limit_minutes],
      [filled, spec.result.file, 'junit', 5]);
    write(dir, 'tests/page.spec.ts', 'FAIL page\n');
    const red = run('tests/page.spec.ts');
    assert.match(red.lines.at(-1), /: red, 1 test\.$/, red.out);
    // The start commit has the file as it was, and runs the same row.
    const start = run('tests/page.spec.ts', '--start');
    assert.match(start.lines.at(-1), /on the start commit [0-9a-f]{12}: green, 1 test\.$/, start.out);
    assert.ok(ran().every((files) => files.join() === 'tests/page.spec.ts'));
  }
});

test('run targeted: a row of a module that gives no result names check-commands.json', () => {
  // Catches: a first line past its length, or one that names the proposal for a row of a module.
  for (const [tool, first] of [['process.exit(1);\n', 'Make the targeted command write its results ' +
    'to its Result file, as check-commands.json states.'], ['process.exit(127);\n', 'Install the ' +
    'tool that the targeted command needs, or fix it in check-commands.json.']]) {
    const { dir, run } = secondTool({ rows: [secondRow('`tests/unit.test.ts`')] });
    write(dir, 'tool/npx.js', tool);
    const got = run('tests/page.spec.ts');
    assert.equal(got.status, 1, got.out);
    assert.equal(got.lines[0], first);
  }
});

test('run targeted: in fix-failed-checks, the row of ## Commands comes before that of a module', () => {
  // The module vitest matches tests/unit.test.ts too.
  for (const track of ['fast-track', 'standard']) {
    const { dir, run, ran } = secondTool({ track, rows: [secondRow('`tests/unit.test.ts`')] });
    const own = run('tests/unit.test.ts');
    assert.equal(own.status, 0, own.out);
    assert.equal(lastRecord(dir).command, 'node tool/marks.js tests/unit.test.ts');
    // Files of both run in one call, each with its row.
    const both = run('tests/unit.test.ts', 'tests/page.spec.ts');
    assert.equal(both.status, 0, both.out);
    assert.match(both.lines.at(-1), /: green, 2 tests\.$/);
    assert.equal(lastRecord(dir).groups.length, 2);
    assert.deepEqual(ran(), [['tests/unit.test.ts'], ['tests/unit.test.ts'], ['tests/page.spec.ts']]);
  }
  // With no path, no row of a module runs.
  const { dir, run } = secondTool({ rows: [secondRow('`tests/unit.test.ts`')] });
  assert.equal(run().status, 0);
  assert.equal(lastRecord(dir).command, 'node tool/lint.js');
});

test('run targeted: in fix-failed-checks, a path of no module or of two exits 3', () => {
  const rows = [secondRow('`tests/unit.test.ts`')];
  const none = secondTool({ rows }).run('tests/other.rb');
  assert.equal(none.status, 3, none.out);
  assert.deepEqual(none.lines.slice(0, 2), ['Give run targeted paths that the Test files of a ' +
    'targeted row match.', '  tests/other.rb matches no targeted row of the approved proposal.']);
  const other = { kind: 'targeted', when: ['package-lock.json'], command: 'node tool/marks.js {path}',
    tests: ['**/*.spec.ts'], result: { file: 'out/junit.xml', format: 'junit' } };
  const two = secondTool({ rows, more: { other } }).run('tests/page.spec.ts');
  assert.equal(two.status, 3, two.out);
  assert.deepEqual(two.lines.slice(0, 2), ['Set harness.extensions.software-factory.check_commands' +
    '.targeted in qory.yaml to other or playwright.', '  other and playwright offer targeted ' +
    'commands for the same files, such as tests/page.spec.ts.']);
  const picked = secondTool({ rows, more: { other }, picks: { targeted: 'other' } });
  assert.equal(picked.run('tests/page.spec.ts').status, 0);
  assert.equal(lastRecord(picked.dir).command, 'node tool/marks.js tests/page.spec.ts');
});

test('run targeted: in another workflow, a path of a second test tool exits 3 as before', () => {
  for (const workflow of ['implement-fast-track', 'resolve-conflicts']) {
    const got = secondTool({ workflow, rows: [secondRow('`tests/unit.test.ts`')] })
      .run('tests/page.spec.ts');
    assert.equal(got.status, 3, got.out);
    assert.equal(got.lines[1], '  tests/page.spec.ts matches no targeted row of the approved proposal.');
  }
});

// implement-fast-track runs the checks that write-acceptance-checks locked by the targeted
// row of the proposal: the lock has no build plan.
test('run locked: on the fast track, it runs the checks of a lock with no build plan', () => {
  const dir = checkout(null);
  commitFiles(dir, 'checks', { 'tests/ac1.test.js': "if (require('../src/a.js').add(2, 2) " +
    "!== 4) throw new Error('ac-1');\n" });
  lockOf(dir, [{ checks: [{ criterion: 'ac-1', path: 'tests/ac1.test.js',
    command: 'node tool/runner.js tests/ac1.test.js' }] }]);
  const row = '| targeted | `node tool/runner.js {path}` | `tests/**` | `out/junit.xml` | ' +
    'junit | none | repository: package.json:13 |';
  const inputs = proposed(dir, proposalText(FAST_TRACK, [...COMMAND_ROWS, row]),
    { commands: TEST });
  const got = call(dir, ['run', 'locked', '--inputs', inputs]);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1),
    /^Ran 1 locked check of acceptance-lock version 1 on [0-9a-f]{12}: 1 green, 0 red\.$/);
  // A change that breaks the criterion makes the check red.
  commitFiles(dir, 'change', { 'src/a.js': 'exports.add = (a, b) => a - b;\n' });
  const red = call(dir, ['run', 'locked', '--inputs', inputs]);
  assert.equal(red.status, 0, red.out);
  assert.match(red.lines.at(-1), /: 0 green, 1 red\.$/);
  assert.equal(lastRecord(dir).state, 'red');
  // A locked file that the code under test changes during the check leaves 0 red on the last
  // line, and the record red: implement-fast-track fails the step on the record's state.
  write(dir, 'src/a.js', "require('fs').appendFileSync('tests/ac1.test.js', '// x\\n');\n" +
    'exports.add = (a, b) => a + b;\n');
  const swapped = call(dir, ['run', 'locked', '--inputs', inputs]);
  assert.equal(swapped.status, 1, swapped.out);
  assert.match(swapped.lines.at(-1),
    /: 1 green, 0 red, and 1 finding on the files of acceptance-lock version 1\.$/);
  assert.equal(lastRecord(dir).state, 'red');
  // The locked file is put back, and the run stays red.
  assert.equal(sh(dir, 'status', '--porcelain', 'tests/ac1.test.js'), '');
});

test('run: on the fast track, a file of the exact change stays, and another is put back', () => {
  const dir = checkout();
  commitFiles(dir, 'files', { 'AGENTS.md': 'one\n', 'locales/en.json': '{}\n',
    'tool/change.js': "for (const one of ['AGENTS.md', 'locales/en.json']) " +
      "require('fs').writeFileSync(one, 'made\\n');\n" });
  ledgerAt(dir, sh(dir, 'rev-parse', 'HEAD'));
  const ledger = path.join(dir, '.qory/artifacts/.reports/build-ledger.json');
  const data = JSON.parse(fs.readFileSync(ledger, 'utf8'));
  Object.assign(data.steps[0], { id: 'small-change', state: 'running' });
  fs.writeFileSync(ledger, JSON.stringify(data));
  const got = call(dir, ['run', 'lint', '--inputs', proposed(dir,
    proposalText(FAST_TRACK, COMMAND_ROWS), { commands: { lint: 'node tool/change.js' } })]);
  assert.equal(got.status, 0, got.out);
  assert.equal(sh(dir, 'status', '--porcelain').trim(), 'M locales/en.json');
  assert.ok(got.lines.includes('  "locales/en.json"'), got.out);
});

test('run targeted: on the fast track, the test command has the limit of full_suite', () => {
  const dir = checkout(null);
  const inputs = proposed(dir, proposalText(FAST_TRACK, COMMAND_ROWS),
    { commands: { test: 'node tool/runner.js' } });
  const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  data.qory.harness_extensions = ofInputs({ full_suite: 30, targeted_checks: 2 }).qory.harness_extensions;
  fs.writeFileSync(inputs, JSON.stringify(data));
  // A minute lasts 10 ms here, so the limit of 30 minutes lasts 300 ms.
  const slow = call(dir, ['run', 'targeted', '--inputs', inputs], { env: { FAKE_MODE: 'sleep' }, minuteMs: 10 });
  assert.equal(slow.status, 1, slow.out);
  assert.deepEqual(slow.lines.slice(0, 2), ['Make the test command faster, or raise ' +
    'command_limits_minutes.full_suite in qory.yaml.', '  It ran past its limit of 30 minutes and was stopped.']);
  assert.equal(lastRecord(dir).limit_minutes, 30);
});

test('run: on the fast track, targeted with a path exits 3, and a proposal with no table ' +
  'too', () => {
  const dir = checkout();
  const inputs = proposed(dir, proposalText(FAST_TRACK, COMMAND_ROWS), { commands: TEST });
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js', '--inputs', inputs]);
  assert.equal(got.status, 3, got.out);
  assert.deepEqual(got.lines.slice(0, 2), [
    'Give run targeted no path: the fast track runs only its full suite.',
    '  ## Commands of the approved proposal has no targeted row.']);
  // --row needs a targeted row, of the proposal or of a build plan.
  const none = 'Give run targeted no --row: with no targeted row, it runs the test command ' +
    'of qory.yaml.';
  const planned = inputsFile({ qory: { harness_extensions: {}, commands: TEST,
    start_artifacts: planless() } });
  for (const [file, cause] of [[inputs, '## Commands of the approved proposal has no targeted ' +
    'row.'], [planned, 'The run has no build plan.']]) {
    const row = call(dir, ['run', 'targeted', '--row', '1', '--inputs', file]);
    assert.equal(row.status, 3, row.out);
    assert.deepEqual(row.lines.slice(0, 2), [none, `  ${cause}`]);
  }
  const bare = proposed(dir, '## Track\n\n' + FAST_TRACK + '\n');
  const lint = call(dir, ['run', 'lint', '--inputs', bare]);
  assert.equal(lint.status, 3, lint.out);
  assert.deepEqual(lint.lines.slice(0, 2), ['Push a new version of the proposal with the table, get it approved, ' +
    'then pull the artifacts.',
    '  The approved proposal has no table with the columns Kind, Command, Test files, ' +
    'Result file, Result format, Rerun, Source under ## Commands.']);
});

test('run: with no fast track in an approved proposal, the build plan counts', () => {
  const dir = checkout();
  // The record names the version of the build plan, and none for the proposal.
  const broken = COMMAND_ROWS;
  const cases = {
    'a standard track': proposed(dir, proposalText('Standard track.', broken)),
    'no approved version': proposed(dir, proposalText(FAST_TRACK, broken), { approved: null }),
    'no file of the approved version': proposed(dir, proposalText(FAST_TRACK, broken),
      { file: false }),
    'no ## Track': proposed(dir, '## Summary\n\nA label changes.\n'),
    // The track of the run counts, not ## Track alone: after a switch to the standard track,
    // the approved proposal still has the fast track.
    'no track in the inputs': proposed(dir, proposalText(FAST_TRACK, broken), { track: null }),
    'the standard track in the inputs': proposed(dir, proposalText(FAST_TRACK, broken),
      { track: 'standard' }),
    'the id fast in the inputs': proposed(dir, proposalText(FAST_TRACK, broken), { track: 'fast' }),
    'a fast track with no kind': proposed(dir, proposalText('Fast track.', broken)),
  };
  for (const [name, inputs] of Object.entries(cases)) {
    const got = call(dir, ['run', 'lint', '--inputs', inputs]);
    assert.equal(got.status, 0, `${name}: ${got.out}`);
    assert.equal(lastRecord(dir).build_plan, 1, name);
  }
  // A folder that no --inputs or --artifacts gives is no pinned folder: its proposal counts
  // for nothing, because an agent can write to it.
  write(dir, '.qory/artifacts/proposal/main/v1/proposal.md', proposalText(FAST_TRACK, broken));
  const index = JSON.parse(fs.readFileSync(path.join(dir, '.qory/artifacts/index.json'), 'utf8'));
  index.artifacts.push({ type: 'proposal', name: 'main', approved_version: 'ver_p1',
    newest_version: 1, versions: [{ id: 'ver_p1', number: 1, writer: { kind: 'person' }, files: [] }] });
  write(dir, '.qory/artifacts/index.json', JSON.stringify(index));
  assert.equal(call(dir, ['run', 'lint']).status, 0);
  assert.equal(lastRecord(dir).build_plan, 1);
});

// ---- limits ------------------------------------------------------------------------------


// inputsFile writes value to a new file <run>/in/inputs.json outside the checkout, as qory
// writes the inputs of a run, and returns its path. qory writes qory.start_commits and
// qory.start_artifacts in every run, so a value with a qory map and neither member gets them
// for the newest checkout: its HEAD, and a copy of its artifact folder. bare leaves them out.
let files = 0;
let newest = null;
const isMap = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const inputsFile = (value, { bare = false } = {}) => {
  files += 1;
  if (!bare && newest && isMap(value) && isMap(value.qory)) {
    const qory = { ...value.qory };
    if (qory.start_commits === undefined) {
      qory.start_commits = [{ path: newest, commit: sh(newest, 'rev-parse', 'HEAD') }];
    }
    if (qory.start_artifacts === undefined) qory.start_artifacts = snapshot(newest);
    value = { ...value, qory };
  }
  const file = path.join(tmp, `run-${files}`, 'in', 'inputs.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  return file;
};
const ofInputs = (value) => ({ qory: { harness_extensions: { 'software-factory': { command_limits_minutes: value } } } });
const ofLimits = (value) => ({ extensions: { 'software-factory': { command_limits_minutes: value } } });
// commandsIn returns the inputs of a run whose qory.yaml sets commands, and limits when given.
const commandsIn = (commands, limits) => ({ qory: { commands, harness_extensions: limits
  ? { 'software-factory': { command_limits_minutes: limits } } : {} } });

test('limits: no --inputs and no harness report give the defaults', () => {
  const dir = checkout();
  assert.deepEqual(limits({ top: dir }),
    { minutes: { full_suite: 60, fast_checks: 10, targeted_checks: 5 }, source: 'no harness report', problem: null, more: [] });
});

test('limits: the inputs.json of --inputs sets them, each key optional, and no software-factory key gives the defaults', () => {
  const dir = checkout();
  const inputs = inputsFile(ofInputs({ targeted_checks: 2, fast_checks: 30 }));
  assert.deepEqual(limits({ inputs, top: dir, env: bound({}) }).minutes,
    { full_suite: 60, fast_checks: 30, targeted_checks: 2 });
  for (const value of [{ qory: { harness_extensions: {} } }, { qory: { harness_extensions: { team: { x: 1 } } } }]) {
    assert.deepEqual(limits({ inputs: inputsFile(value), top: dir, env: bound({}) }),
      { minutes: { full_suite: 60, fast_checks: 10, targeted_checks: 5 }, source: 'inputs.json', problem: null, more: [] }, JSON.stringify(value));
  }
  const other = { qory: { harness_extensions: { 'software-factory': { remove_kinds: ['a comment'],
    add_sensitive_areas: [{ name: 'payments', patterns: ['billing/**'] }] }, team: { x: 1 } } } };
  assert.equal(limits({ inputs: inputsFile(other), top: dir, env: bound({}) }).problem, null);
  // The harness report counts for nothing when --inputs is given.
  write(dir, '.qory/harness-report.json', JSON.stringify(ofLimits({ targeted_checks: 4 })));
  const got = call(dir, ['run', 'targeted', '--inputs', inputs]);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual([lastRecord(dir).limit_minutes, lastRecord(dir).limit_source, lastRecord(dir).paths],
    [2, 'inputs.json', []]);
  assert.equal(call(dir, ['run', 'targeted', 'tests/a.test.js', '--inputs', inputs]).status, 0);
  assert.deepEqual(lastRecord(dir).paths, ['tests/a.test.js']);
});

test('limits: with --inputs, a key in the qory.yaml of the checkout sets no limit', () => {
  const dir = checkout();
  write(dir, 'qory.yaml', 'harness:\n  extensions:\n    software-factory:\n      command_limits_minutes:\n' +
    '        targeted_checks: 3\n');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-am', 'limits');
  const withKey = inputsFile(ofInputs({ targeted_checks: 2 }));
  assert.equal(call(dir, ['run', 'targeted', 'tests/a.test.js', '--inputs', withKey]).status, 0);
  assert.deepEqual([lastRecord(dir).limit_minutes, lastRecord(dir).limit_source], [2, 'inputs.json']);
  const without = inputsFile({ qory: { harness_extensions: {} } });
  assert.equal(call(dir, ['run', 'targeted', 'tests/a.test.js', '--inputs', without]).status, 0);
  assert.deepEqual([lastRecord(dir).limit_minutes, lastRecord(dir).limit_source], [5, 'inputs.json']);
});

test('limits: an inputs.json with no qory or qory.harness_extensions member exits 3', () => {
  const dir = checkout();
  for (const value of [{}, { qory: {} }]) {
    const got = call(dir, ['run', 'targeted', '--inputs', inputsFile(value)]);
    assert.equal(got.status, 3, got.out);
    assert.equal(got.lines[0], 'Give --inputs the inputs.json that qory wrote for the run.');
    assert.match(got.lines[1], /^  inputs\.json has no member qory(\.harness_extensions)?, which qory writes, so the (settings|start)/);
  }
});

test('limits: a bad file of --inputs or a bad value in it exits 3 with the reason', () => {
  const dir = checkout();
  const problem = (inputs) => limits({ inputs, top: dir, env: bound({}) }).problem;
  const reason = (inputs) => limits({ inputs, top: dir, env: bound({}) }).more.join(' ');
  const pass = 'Give --inputs the inputs.json that qory wrote for the run.';
  const missing = path.join(dir, 'none', 'in', 'inputs.json');
  assert.equal(problem(missing), pass);
  assert.match(reason(missing), /^".*none\/in\/inputs\.json" cannot be read, so the settings of the repository are unknown\.$/);
  assert.match(reason(inputsFile('{')), /inputs\.json" is no valid JSON/);
  assert.match(reason(inputsFile('[]')), /inputs\.json is no JSON object/);
  assert.match(reason(inputsFile({ qory: { harness_extensions: [] } })), /qory\.harness_extensions in inputs\.json is a list, not a map/);
  // qory writes qory and qory.harness_extensions in every run: a file without them is red.
  for (const value of [{}, { other: 1 }, { qory: {} }, { qory: { model: 'x' } }]) {
    assert.equal(problem(inputsFile(value)), pass, JSON.stringify(value));
  }
  assert.match(reason(inputsFile({})), /^inputs\.json has no member qory, which qory writes, so /);
  assert.match(reason(inputsFile({ qory: {} })), /^inputs\.json has no member qory\.harness_extensions, which qory writes, so /);
  assert.equal(problem(inputsFile(ofInputs({ targeted_checks: 0 }))),
    'Set command_limits_minutes.targeted_checks in qory.yaml to at least 1.\nIt is 0.');
  assert.equal(problem(inputsFile(ofInputs({ fast_checks: '10' }))),
    'Write command_limits_minutes.fast_checks in qory.yaml as a whole number.\nIt is text.');
  assert.equal(problem(inputsFile(ofInputs({ fast_checks: 2.5 }))),
    'Round command_limits_minutes.fast_checks in qory.yaml to a whole number.\nIt is 2.5.');
  for (const key of ['full_suite', 'fast_checks', 'targeted_checks']) {
    const over = limits({ inputs: inputsFile(ofInputs({ [key]: 90 })), top: dir, env: bound({}) });
    assert.equal(over.problem,
      `Set command_limits_minutes.${key} in qory.yaml to at most 60.\nIt is 90.`);
    assert.deepEqual(over.more, []);
  }
  assert.match(problem(inputsFile(ofInputs({ suite: 5 }))), /^Remove the member "suite" from command_limits_minutes/);
  assert.match(problem(inputsFile(ofInputs(null))), /as an object\.\nIt is null\./);
  // Only command_limits_minutes sets the limits: another key, even an unknown one, changes none.
  assert.equal(problem(inputsFile({ qory: { harness_extensions: { 'software-factory': { limits: 1, remove_kinds: 'x' } } } })), null);
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const bad = inputsFile(ofInputs({ fast_checks: 0 }));
  for (const argv of [['run', 'lint'], ['run', 'targeted', 'tests/a.test.js'], ['scope', 'deliverable:d-1'], ['freeze', 'deliverable:d-1']]) {
    const got = call(dir, [...argv, '--inputs', bad]);
    assert.equal(got.status, 3, `${argv.join(' ')}: ${got.out}`);
    assert.equal(got.lines[0], 'Set command_limits_minutes.fast_checks in qory.yaml to at least 1.');
    assert.equal(got.lines[1], '  It is 0.');
  }
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  assert.equal(call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js', '--inputs', bad]).status, 3);
  for (const argv of [['run', 'lint', '--inputs'], ['scope', 'deliverable:d-1', '--inputs', 'a', '--inputs', 'b'], ['freeze', 'deliverable:d-1', '--inputs', '--base']]) {
    const got = call(dir, argv);
    assert.equal(got.status, 2, argv.join(' '));
  }
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--inputs', inputsFile({})]).status, 3);
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--inputs',
    inputsFile({ qory: { harness_extensions: {} } })]).status, 0);
});

test('limits: without --inputs, the harness report at the top of the checkout sets them', () => {
  const dir = checkout();
  write(dir, '.qory/harness-report.json', JSON.stringify(ofLimits({ fast_checks: 3 })));
  assert.deepEqual(limits({ top: dir }),
    { minutes: { full_suite: 60, fast_checks: 3, targeted_checks: 5 }, source: '.qory/harness-report.json', problem: null, more: [] });
  write(dir, '.qory/harness-report.json', JSON.stringify({ target: 'claude' }));
  assert.deepEqual(limits({ top: dir }).minutes, { full_suite: 60, fast_checks: 10, targeted_checks: 5 });
  write(dir, '.qory/harness-report.json', JSON.stringify({ extensions: { team: {} } }));
  assert.deepEqual(limits({ top: dir }).minutes, { full_suite: 60, fast_checks: 10, targeted_checks: 5 });
  write(dir, '.qory/harness-report.json', '{');
  assert.equal(limits({ top: dir }).problem, 'Compose the harness again with qory harness compose.');
  assert.match(limits({ top: dir }).more[0], /^\.qory\/harness-report\.json is no valid JSON, so the settings/);
  const got = call(dir, ['run', 'targeted']);
  assert.equal(got.status, 1);
  assert.match(got.lines.at(-1), /^Ran no targeted command on [0-9a-f]{12}: its time limit is unknown, so the check is red\./);
  assert.equal(lastRecord(dir).state, 'red');
  write(dir, '.qory/harness-report.json', JSON.stringify(ofLimits({ fast_checks: -1 })));
  assert.match(limits({ top: dir }).problem, /to at least 1\.\nIt is -1\.$/);
});

test('limits: a harness report with extensions that is no map has the fix first and the cause after it', () => {
  const dir = checkout();
  write(dir, '.qory/harness-report.json', JSON.stringify({ version: 1, extensions: [] }));
  assert.equal(limits({ top: dir }).problem, 'Write harness.extensions in qory.yaml as a map.\nIt is a list.');
});

test('limits: each finding of the schema on the limits prints at column 0, as before', () => {
  const dir = checkout();
  const wrong = { fast_checks: 0, targeted_checks: -1 };
  write(dir, '.qory/harness-report.json', JSON.stringify(ofLimits(wrong)));
  assert.equal(limits({ top: dir }).listed, true);
  const both = [
    'Set command_limits_minutes.fast_checks in qory.yaml to at least 1.', '  It is 0.',
    'Set command_limits_minutes.targeted_checks in qory.yaml to at least 1.', '  It is -1.',
  ];
  const red = call(dir, ['run', 'targeted']);
  assert.equal(red.status, 1, red.out);
  assert.deepEqual(red.lines.slice(0, 4), both);
  const bad = inputsFile(ofInputs(wrong));
  for (const argv of [['run', 'lint'], ['run', 'targeted'], ['scope', 'deliverable:d-1']]) {
    const got = call(dir, [...argv, '--inputs', bad]);
    assert.equal(got.status, 3, `${argv.join(' ')}: ${got.out}`);
    assert.deepEqual(got.lines.slice(0, 4), both, argv.join(' '));
  }
});

test('extensions: the shared check covers the four keys and refuses null and other shapes', () => {
  const ok = { remove_kinds: [], remove_sensitive_areas: ['billing'], add_sensitive_areas: [],
    command_limits_minutes: { full_suite: 60 } };
  assert.deepEqual(extensions.check(ok), []);
  assert.equal(extensions.check({ remove_kinds: null }).length, 1);
  assert.equal(extensions.check({ add_sensitive_areas: [{ name: 'a', patterns: [] }] }).length, 1);
  assert.equal(extensions.check({ add_sensitive_areas: [{ name: 'a', patterns: ['x'], y: 1 }] }).length, 1);
  assert.deepEqual(extensions.check({ remove_kinds: 'x' }, ['command_limits_minutes']), []);
  assert.deepEqual(extensions.check([]), ['Write harness.extensions.software-factory in qory.yaml as a map.\nIt is a list.']);
  // Every finding has its fix, at most 100 characters, on the first line and the cause on the next,
  // and a place counts from 1.
  const all = extensions.check({ remove_kinds: [1], add_sensitive_areas: [{ name: '', patterns: [''] }],
    command_limits_minutes: { full_suite: 0 }, ['k'.repeat(120)]: 1 });
  assert.deepEqual(all.map((one) => one.split('\n')[0]), [
    'Write item 1 of remove_kinds in qory.yaml as text.',
    'Write name of area 1 of add_sensitive_areas in qory.yaml as text of at least 1 character.',
    'Write pattern 1 of area 1 of add_sensitive_areas in qory.yaml as text of at least 1 character.',
    'Set command_limits_minutes.full_suite in qory.yaml to at least 1.',
    `Remove the key "${'k'.repeat(25)}..." from harness.extensions.software-factory in qory.yaml.`]);
  for (const one of all) assert.ok([...one.split('\n')[0]].length <= 100 && one.split('\n').length === 2, one);
});

// ---- scope -------------------------------------------------------------------------------

test('scope: a change outside the deliverable\'s scope fails, one inside passes', () => {
  const dir = checkout();
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  write(dir, 'lib/new.js', 'exports.x = 1;\n');
  assert.equal(call(dir, ['scope', 'deliverable:d-1']).status, 0);
  write(dir, 'src/b.js', 'exports.b = 1;\n');
  const got = call(dir, ['scope', 'deliverable:d-1']);
  answered(got);
  assert.deepEqual(got.lines, [
    'Undo the change to "src/b.js", or end the step as failed: it is outside the scope.',
    '  The scope is the files of d-1, which build plan version 1 lists as src/a.js, lib/.',
    'Checked 3 changed paths against the files of d-1: 1 outside.',
  ]);
});

test('scope: a Files path with [ ] matches only that path, not the paths of the glob', () => {
  const plan = PLAN().replace('`src/a.js`, `lib/`', '`app/[locale]/page.tsx`, `app/(shop)/`');
  const dir = checkout(plan);
  write(dir, 'app/[locale]/page.tsx', 'export default 1;\n');
  write(dir, 'app/(shop)/cart.tsx', 'export default 2;\n');
  assert.equal(call(dir, ['scope', 'deliverable:d-1']).status, 0);
  // app/l/page.tsx matches the glob app/[locale]/page.tsx, and is outside the scope.
  write(dir, 'app/l/page.tsx', 'export default 3;\n');
  const got = call(dir, ['scope', 'deliverable:d-1']);
  answered(got);
  assert.deepEqual(got.lines.slice(0, 1), ['Undo the change to "app/l/page.tsx", or end the ' +
    'step as failed: it is outside the scope.']);
  // freeze commits the paths of the Files, and git reads them as they are.
  fs.rmSync(path.join(dir, 'app/l'), { recursive: true });
  const frozen = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(frozen.status, 0, frozen.out);
  assert.equal(sh(dir, 'show', '--name-only', '--format=', 'HEAD'),
    'app/(shop)/cart.tsx\napp/[locale]/page.tsx');
});

test('scope: harness files count as any path, and .qory and an untracked result file as none', () => {
  const dir = checkout();
  fs.writeFileSync(path.join(dir, '.gitignore'), '');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-am', 'no ignore');
  write(dir, 'qory.yaml', 'harness: {modules: []}\n');
  write(dir, 'hooks/stop.js', 'process.exitCode = 0;\n');
  write(dir, '.qory/notes.md', 'notes\n');
  write(dir, 'out/junit.xml', '<testsuites/>');
  const d2 = call(dir, ['scope', 'deliverable:d-2']);
  assert.equal(d2.status, 0, d2.out);
  assert.equal(d2.lines.at(-1), 'Passed: 2 changed paths in the files of d-2.');
  const d1 = call(dir, ['scope', 'deliverable:d-1']);
  answered(d1);
  assert.equal(d1.lines.length, 4);
  assert.equal(call(dir, ['scope', 'fix:f1']).status, 0);
  // A fix of a point of a member's feedback is judged as a fix of a finding is.
  assert.equal(call(dir, ['scope', 'fix:p1']).status, 0);
  // small-change has no row in a build plan: it is a step only on the fast track.
  const small = call(dir, ['scope', 'small-change']);
  assert.equal(small.status, 2, small.out);
  assert.equal(`${small.out}${small.err}`.split('\n')[0],
    'Give scope small-change only on the fast track.');
});

test('scope: both paths of a rename, and commits since --base, count', () => {
  const dir = checkout();
  sh(dir, 'mv', 'src/a.js', 'src/b.js');
  const renamed = call(dir, ['scope', 'deliverable:d-1']);
  answered(renamed);
  assert.match(renamed.lines[0], /^Undo the change to "src\/b\.js"/);
  sh(dir, 'mv', 'src/b.js', 'src/a.js');
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'docs/x.md', 'x\n');
  sh(dir, 'add', 'docs/x.md');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'docs');
  assert.equal(call(dir, ['scope', 'deliverable:d-1']).status, 0);
  const based = call(dir, ['scope', 'deliverable:d-1', '--base', start]);
  answered(based);
  assert.match(based.lines[0], /^Take "docs\/x\.md" out of the commits since the base: it is outside the scope\.$/);
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--base', 'abcdef1'.repeat(6).slice(0, 40)]).status, 3);
});

test('scope --base: a committed path and a change outside one scope each keep their lines', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  commitFiles(dir, 'docs', { 'docs/x.md': 'x\n' });
  write(dir, 'src/b.js', 'exports.b = 1;\n');
  const got = call(dir, ['scope', 'deliverable:d-1', '--base', start]);
  assert.equal(got.status, 0, got.out);
  // Each finding has the lines of the scope, and the committed path the example and the
  // line to report too.
  const listed = '  The scope is the files of d-1, which build plan version 1 lists as src/a.js, lib/.';
  assert.deepEqual(got.lines.slice(0, -2), [
    'Undo the change to "src/b.js", or end the step as failed: it is outside the scope.',
    listed,
    'Take "docs/x.md" out of the commits since the base: it is outside the scope.',
    ...CONTEXT,
    listed,
  ]);
  assert.equal(got.lines.at(-1), 'Checked 2 changed paths against the files of d-1: 2 outside.');
});

test('scope --base: a short id exits 2, and a tag named like an id never takes its place', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'docs/x.md', 'x\n');
  sh(dir, 'add', 'docs/x.md');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'docs');
  // A tag on HEAD whose name is the start of the start commit's id: git resolves a ref
  // before a short id.
  sh(dir, 'tag', start.slice(0, 7));
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--base', start.slice(0, 7)]).status, 2);
  const based = call(dir, ['scope', 'deliverable:d-1', '--base', start]);
  assert.equal(based.status, 0, based.out);
  assert.match(based.lines[0], /^Take "docs\/x\.md" out of the commits since the base: it is outside the scope\.$/);
  // A tag whose name is a full id of 40 digits that no commit has is none either.
  const fake = 'f'.repeat(40);
  sh(dir, 'tag', fake);
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--base', fake]).status, 3);
});

test('scope --base: a committed name with a line break is one path, not two', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  // The name "src/a.js<LF>lib/x" is outside src/a.js and lib/; split at the line break, its
  // two parts would be inside.
  const blob = childProcess.spawnSync('git', ['-C', dir, 'hash-object', '-w', '--stdin'],
    { input: 'x\n', encoding: 'utf8' }).stdout.trim();
  const added = childProcess.spawnSync('git', ['-C', dir, 'update-index', '--add', '-z', '--index-info'],
    { input: `100644 ${blob}\tsrc/a.js\nlib/x\0` });
  assert.equal(added.status, 0, String(added.stderr));
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'newline');
  sh(dir, 'rm', '-q', '--cached', 'src/a.js\nlib/x');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'gone');
  const got = call(dir, ['scope', 'deliverable:d-1', '--base', start]);
  assert.equal(got.status, 0, got.out);
  // A line shows a line break of a name as a space.
  assert.match(got.lines[0], /^Take "src\/a\.js lib\/x" out of the commits since the base: it is outside the scope\.$/);
  assert.deepEqual(got.lines.slice(-2), [`Scanned 2 commits since ${start.slice(0, 12)} for keys: 0 findings.`,
    'Checked 1 changed path against the files of d-1: 1 outside.']);
});

test('scope --base: past 500 commits, the scan for keys counts the fix and its cause as 2 findings', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const branch = sh(dir, 'symbolic-ref', 'HEAD');
  // 501 empty commits on the branch, in one call of git fast-import.
  const stream = Array.from({ length: 501 }, (_, at) => `commit ${branch}\n` +
    `committer t <t@example.com> ${at} +0000\ndata 2\nc\n${at ? '' : `from ${start}\n`}\n`).join('');
  const imported = childProcess.spawnSync('git', ['-C', dir, 'fast-import', '--quiet'], { input: stream });
  assert.equal(imported.status, 0, String(imported.stderr));
  const fix = `Push at most 500 commits since ${start.slice(0, 12)}, such as by squashing them, then scope again.`;
  const got = call(dir, ['scope', 'deliverable:d-1', '--base', start]);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), [fix, '  scope scans at most 500 commits for keys, and there are more.']);
  assert.ok(got.lines[0].length <= 100, got.lines[0]);
  assert.deepEqual(got.lines.slice(-2), [`Scanned 501 commits since ${start.slice(0, 12)} for keys: 2 findings.`,
    'Checked 0 changed paths against the files of d-1: 0 outside.']);
  const frozen = call(dir, ['freeze', 'deliverable:d-1', '--base', start]);
  assert.equal(frozen.status, 0, frozen.out);
  assert.equal(frozen.lines.at(-1), 'Froze nothing: the scan for keys has 2 findings.');
});

test('scope --base: a committed path under .qory is outside a scope that lists .qory/', () => {
  const dir = checkout(PLAN().replace('`src/a.js`, `lib/`', '`src/a.js`, `.qory/`'));
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, '.qory/notes.md', 'pushed with the commit\n');
  sh(dir, 'add', '-f', '.qory/notes.md');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'notes');
  const got = call(dir, ['scope', 'deliverable:d-1', '--base', start]);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines[0], /^Take "\.qory\/notes\.md" out of the commits since the base: it is outside the scope\.$/);
});

test('scope: wrong arguments exit 2, an unknown deliverable or a bad Files cell exit 3', () => {
  const dir = checkout();
  for (const argv of [['scope'], ['scope', 'd-1'], ['scope', 'deliverable:d-1', '--base'],
    ['scope', 'deliverable:d-1', '--base', 'HEAD']]) {
    assert.equal(call(dir, argv).status, 2, argv.join(' '));
  }
  assert.match(call(dir, ['scope', 'deliverable:d-9']).lines[0], /^Give scope a deliverable of the build plan: version 1 has no d-9\.$/);
  const bad = checkout(PLAN().replace('`src/a.js`, `lib/`', '`../a.js`'));
  const got = call(bad, ['scope', 'deliverable:d-1']);
  assert.equal(got.status, 3);
  assert.deepEqual(got.lines.slice(0, 2), ['Fix the Files of d-1 in the build plan, then push it.',
    '  In the Files of d-1, "../a.js" is no path in the checkout.']);
});

// ---- freeze ------------------------------------------------------------------------------

// Catches: a commit message with the log's message, which only Build's agents need.
test('freeze: the message leaves out the test that failed elsewhere', () => {
  const dir = checkout(PLAN().replace('Add the sum.',
    'Add the sum. Failed elsewhere: tests/a.test.js: "expected 3, got 2".'));
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const got = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.equal(sh(dir, 'log', '-1', '--format=%s'), 'deliverable:d-1: Add the sum.');
});

test('freeze: commits the step as qory, with the change of its deliverable as the message', () => {
  const dir = checkout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  write(dir, 'lib/new.js', 'exports.x = 1;\n');
  write(dir, '.qory/notes.md', 'kept out\n');
  // A hook that would change the commit after the scan: freeze runs no hook.
  write(dir, '.git/hooks/pre-commit', '#!/bin/sh\ntouch "$(git rev-parse --show-toplevel)/hook-ran"\n');
  fs.chmodSync(path.join(dir, '.git/hooks/pre-commit'), 0o755);
  const got = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  const commit = sh(dir, 'rev-parse', 'HEAD');
  assert.equal(got.lines.at(-1), `Froze deliverable:d-1 as commit ${commit}: 2 changed paths.`);
  assert.equal(sh(dir, 'rev-parse', 'HEAD~1'), head);
  assert.equal(sh(dir, 'log', '-1', '--format=%an <%ae>|%cn|%s'), 'qory <qory@localhost>|qory|deliverable:d-1: Add the sum.');
  assert.equal(sh(dir, 'status', '--porcelain', '--untracked-files=all'), '');
  assert.equal(sh(dir, 'show', '--name-only', '--format=', 'HEAD'), 'lib/new.js\nsrc/a.js');
  assert.ok(!fs.existsSync(path.join(dir, 'hook-ran')));
});

test('freeze: a planted secret stops it, its value is never printed, and nothing changes', () => {
  const dir = checkout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', `exports.add = (a, b) => a + b;\nexports.key = '${TOKEN}';\n`);
  write(dir, 'lib/env.js', 'exports.v = "value-of-a-run-secret-42";\n');
  write(dir, 'lib/pem.js', `exports.k = \`-----BEGIN ${'RSA'} PRIVATE KEY-----\`;\n`);
  sh(dir, 'add', 'lib/env.js');
  const got = call(dir, ['freeze', 'deliverable:d-1'], { env: { RUN_API_TOKEN: 'value-of-a-run-secret-42' } });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines, [
    'Remove the value of a secret variable from "lib/env.js", line 1, then freeze again.',
    'Remove a private key from "lib/pem.js", line 1, then freeze again.',
    'Remove a key of the shape github-personal-access-token from "src/a.js", line 2, then freeze again.',
    'Froze nothing: the scan for keys has 3 findings.',
  ]);
  assert.ok(!got.out.includes(TOKEN) && !got.out.includes('value-of-a-run-secret-42') && !got.err.includes(TOKEN));
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  assert.equal(sh(dir, 'diff', '--cached', '--name-only'), 'lib/env.js');
  assert.match(fs.readFileSync(path.join(dir, 'src/a.js'), 'utf8'), /ghp_/);
});

test('freeze: a change outside the scope, no change, and a key in a commit since --base stop it', () => {
  const dir = checkout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/b.js', 'exports.b = 1;\n');
  const outside = call(dir, ['freeze', 'deliverable:d-1']);
  answered(outside);
  assert.equal(outside.lines.at(-1), 'Froze nothing: 1 changed path is outside the files of d-1.');
  fs.rmSync(path.join(dir, 'src/b.js'));
  const nothing = call(dir, ['freeze', 'deliverable:d-1']);
  answered(nothing);
  assert.match(nothing.lines[0], /^Change a file of the scope first, or end the step as failed/);
  write(dir, 'lib/k.js', `exports.k = '${TOKEN}';\n`);
  sh(dir, 'add', 'lib/k.js');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'agent');
  assert.equal(sh(dir, 'rev-parse', 'HEAD~1'), head);
  const based = call(dir, ['freeze', 'deliverable:d-1', '--base', head]);
  answered(based);
  assert.match(based.lines[0], /^Rewrite commit [0-9a-f]{12} without a key in "lib\/k\.js", line 1\.$/);
  assert.equal(based.lines[1], '  The key has the shape github-personal-access-token.');
  // qory pushes every commit that no remote branch has, so freeze scans it without --base.
  fs.rmSync(path.join(dir, 'lib/k.js'));
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-am', 'undo');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const undone = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(undone.status, 0, undone.out);
  assert.match(undone.lines[0], /^Rewrite commit [0-9a-f]{12} without a key in "lib\/k\.js"/);
  assert.ok(!undone.out.includes(TOKEN));
  // A commit that a remote branch has is pushed already, and no scan of it helps.
  sh(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  assert.equal(call(dir, ['freeze', 'deliverable:d-1']).status, 0);
});

test('freeze: a key in a file name or in the plan\'s change, and a line of a secret value', () => {
  const dir = checkout(PLAN().replace('Add the sum.', `Add the sum with ${TOKEN}.`));
  write(dir, `lib/${TOKEN}.js`, 'exports.x = 1;\n');
  const name = call(dir, ['freeze', 'deliverable:d-1']);
  answered(name);
  assert.equal(name.lines[0], 'Remove a key of the shape github-personal-access-token from the name of a file, then freeze again.');
  assert.ok(!name.out.includes(TOKEN));
  fs.rmSync(path.join(dir, `lib/${TOKEN}.js`));
  const value = '{\n  "type": "service",\n  "private": "q8Zr4Lm2Wx9Kp3Tn"\n}';
  write(dir, 'lib/s.json', `${value}\n`);
  const lines = call(dir, ['freeze', 'deliverable:d-1'], { env: { SERVICE_CREDENTIALS: value } });
  assert.equal(lines.status, 0, lines.out);
  assert.match(lines.lines[0], /^Remove the value of a secret variable from "lib\/s\.json", line 2, then freeze again/);
  assert.ok(!lines.out.includes('q8Zr4Lm2Wx9Kp3Tn'));
  const frozen = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(frozen.status, 0, frozen.out);
  assert.equal(sh(dir, 'log', '-1', '--format=%s'), 'deliverable:d-1');
});

test('scope: a change to a file that the index marks skip-worktree or assume-unchanged counts', () => {
  const dir = checkout();
  sh(dir, 'update-index', '--skip-worktree', 'qory.yaml');
  sh(dir, 'update-index', '--assume-unchanged', 'tool/lint.js');
  assert.equal(call(dir, ['scope', 'deliverable:d-1']).status, 0);
  write(dir, 'qory.yaml', 'harness: { changed: true }\n');
  fs.rmSync(path.join(dir, 'tool/lint.js'));
  const got = call(dir, ['scope', 'deliverable:d-1']);
  answered(got);
  assert.deepEqual(got.lines.slice(0, 2).map((line) => line.split(',')[0]).sort(),
    ['Undo the change to "qory.yaml"', 'Undo the change to "tool/lint.js"']);
});

test('freeze: a key in the message or a header of a commit stops it', () => {
  const dir = checkout();
  sh(dir, '-c', 'user.name=t', '-c', `user.email=${TOKEN}@example.com`, 'commit', '-q', '--allow-empty', '-m', 'agent');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const header = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(header.status, 0, header.out);
  assert.match(header.lines[0], /^Rewrite the message and headers of commit [0-9a-f]{12} without a key\.$/);
  sh(dir, 'reset', '-q', '--soft', 'HEAD~1');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', `agent ${TOKEN}`);
  const body = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(body.status, 0, body.out);
  assert.match(body.lines[0], /^Rewrite the message and headers of commit /);
  assert.ok(!header.out.includes(TOKEN) && !body.out.includes(TOKEN));
});

// commitIndex adds each entry of info, `<mode> <id>\t<name>` as bytes, to the index of dir
// with git update-index -z --index-info, and commits it.
function commitIndex(dir, info, message) {
  const ran = childProcess.spawnSync('git', ['-C', dir, 'update-index', '--add', '-z', '--index-info'],
    { input: info });
  assert.equal(ran.status, 0, String(ran.stderr));
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', message);
}

const blobOf = (dir, text) => childProcess.spawnSync('git', ['-C', dir, 'hash-object', '-w', '--stdin'],
  { input: text, encoding: 'utf8' }).stdout.trim();

test('freeze: a key in a commit\'s file whose name is not UTF-8 stops it', () => {
  const dir = checkout();
  const blob = blobOf(dir, `exports.k = '${TOKEN}';\n`);
  const name = Buffer.concat([Buffer.from('lib/k'), Buffer.from([0xff]), Buffer.from('.js')]);
  commitIndex(dir, Buffer.concat([Buffer.from(`100644 ${blob}\t`), name, Buffer.from([0])]), 'agent');
  commitIndex(dir, Buffer.concat([Buffer.from(`0 ${'0'.repeat(40)}\t`), name, Buffer.from([0])]), 'undo');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const got = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.ok(got.lines.some((line) => /^Rename "lib\/k�\.js" in commit [0-9a-f]{12} to UTF-8, then freeze again: the name is not UTF-8\.$/.test(line)), got.out);
  assert.ok(got.lines.some((line) => /^Rewrite commit [0-9a-f]{12} without a key in "lib\/k�\.js", line 1/.test(line)), got.out);
  assert.ok(!got.out.includes(TOKEN));
});

test('freeze: a commit\'s message in UTF-16 or with a NUL byte stops it', () => {
  const dir = checkout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  const tree = sh(dir, 'rev-parse', 'HEAD^{tree}');
  const who = 't <t@example.com> 1700000000 +0000';
  const object = (headers, body) => {
    const ran = childProcess.spawnSync('git', ['-C', dir, 'hash-object', '-t', 'commit', '-w', '--literally', '--stdin'],
      { input: Buffer.concat([Buffer.from(`tree ${tree}\nparent ${head}\nauthor ${who}\ncommitter ${who}\n${headers}\n`), body]) });
    assert.equal(ran.status, 0, String(ran.stderr));
    return String(ran.stdout).trim();
  };
  sh(dir, 'update-ref', 'HEAD', object('encoding UTF-16LE\n', Buffer.from(`agent ${TOKEN}\n`, 'utf16le')));
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const utf16 = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(utf16.status, 0, utf16.out);
  assert.match(utf16.lines[0], /^Rewrite commit [0-9a-f]{12} with a message in UTF-8, then freeze again: the scan reads only UTF-8\.$/);
  sh(dir, 'update-ref', 'HEAD', object('', Buffer.from(`agent\0${TOKEN}\n`)));
  const nul = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(nul.status, 0, nul.out);
  assert.match(nul.lines[0], /with a message in UTF-8/);
  sh(dir, 'update-ref', 'HEAD', object('encoding utf-8\n', Buffer.from('agent\n')));
  assert.equal(call(dir, ['freeze', 'deliverable:d-1']).status, 0);
});

test('freeze: a repository inside the checkout in a commit since the last push stops it', () => {
  const dir = checkout();
  const commit = sh(dir, 'rev-parse', 'HEAD');
  commitIndex(dir, Buffer.from(`160000 ${commit}\tlib/sub\0`), 'sub');
  commitIndex(dir, Buffer.from(`0 ${'0'.repeat(40)}\tlib/sub\0`), 'no sub');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const got = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines[0], /^Rewrite commit [0-9a-f]{12} without the repository "lib\/sub": freeze scans no repository\.$/);
});

test('scope --base: a path under .qory in an earlier commit is outside the scope', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, '.qory/notes.md', 'pushed with the commit\n');
  sh(dir, 'add', '-f', '.qory/notes.md');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'notes');
  const got = call(dir, ['scope', 'fix:f1', '--base', start]);
  assert.equal(got.status, 0, got.out);
  assert.equal(got.lines[0], 'Take ".qory/notes.md" out of the commits since the base: it is outside the scope.');
  assert.deepEqual(got.lines.slice(1, 4), CONTEXT);
  assert.match(got.lines[4], /^  The scope is the files of the deliverables, /);
});

test('freeze: leaves out .qory when .gitignore does not ignore it', () => {
  const dir = checkout();
  fs.writeFileSync(path.join(dir, '.gitignore'), '');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-am', 'no ignore');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  write(dir, '.qory/notes.md', 'notes\n');
  const got = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.equal(sh(dir, 'show', '--name-only', '--format=', 'HEAD'), 'src/a.js');
  assert.match(sh(dir, 'status', '--porcelain'), /^\?\? \.qory\/$/);
});

test('scope: a change whose times and size an agent restored still counts', () => {
  const dir = checkout();
  const file = path.join(dir, 'tool/lint.js');
  const old = new Date('2020-01-01T00:00:00Z');
  fs.utimesSync(file, old, old);
  sh(dir, 'update-index', '--refresh');
  sh(dir, 'config', 'core.trustctime', 'false');
  sh(dir, 'config', 'core.checkStat', 'minimal');
  // git compares the change time by the second: the write comes in a later second.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
  fs.writeFileSync(file, 'process.exitCode = process.env.FAKE_LINT ? 3 : 0;\n');
  fs.utimesSync(file, old, old);
  const got = call(dir, ['scope', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines[0], /^Undo the change to "tool\/lint\.js"/);
});

test('scope and freeze: a pattern in .git/info/exclude is red', () => {
  const dir = checkout();
  const exclude = sh(dir, 'rev-parse', '--git-path', 'info/exclude');
  fs.appendFileSync(path.resolve(dir, exclude), '# a comment\n\n');
  assert.equal(call(dir, ['scope', 'deliverable:d-1']).status, 0);
  fs.appendFileSync(path.resolve(dir, exclude), 'tests/setup.js\n');
  write(dir, 'tests/setup.js', 'globalThis.add = () => 3;\n');
  const got = call(dir, ['scope', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), [EXCLUDED, '  "tests/setup.js"']);
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  answered(call(dir, ['freeze', 'deliverable:d-1']));
  // A global excludes file hides nothing from the check.
  fs.writeFileSync(path.resolve(dir, exclude), '');
  write(dir, 'global-ignore', 'tests/setup.js\n');
  sh(dir, 'config', 'core.excludesFile', path.join(dir, 'global-ignore'));
  assert.match(call(dir, ['scope', 'deliverable:d-1']).out, /Undo the change to "tests\/setup\.js"/);
});

// What .git/info/exclude of a checkout has in the tests of the line that qory writes there:
// each text of QORY_LINES is no finding, and each text of PATTERNS is red, with its first
// pattern as a finding shows it.
const QORY_LINES = ['/.qory\n', '/.qory', '/.qory/in/\n', '# a comment\n/.qory\n/.qory/in/\n',
  '# a comment\r\n\r\n  \r\n/.qory\r\n/.qory/in/\r\n'];
const PATTERNS = [['.qory', '".qory"'], ['.qory/', '".qory/"'], ['/.qoryx', '"/.qoryx"'],
  ['/.qory*', '"/.qory*"'], [' /.qory', '" /.qory"'], ['\t/.qory', '"\\t/.qory"'],
  ['/.qory ', '"/.qory "'], ['/.qory\t', '"/.qory\\t"'], [' /.qory/in/', '" /.qory/in/"'],
  ['!/.qory', '"!/.qory"'], ['/.QORY', '"/.QORY"'], ['/.QORY/in/', '"/.QORY/in/"'],
  ['/.qory\ntests/setup.js', '"tests/setup.js"'], ['/.qory\n/.qoryx\n.qory', '"/.qoryx"'],
  ['tests/setup.js\n/.qory/in/', '"tests/setup.js"'], ['\t', '"\\t"'], [' \t', '" \\t"'],
  ['\f', '"\\f"'], ['\u00a0', '"\u00a0"'], ['\u00a0/.qory', '"\u00a0/.qory"'],
  ['/.qory\u00a0', '"/.qory\u00a0"'], ['/.qory\n\u00a0', '"\u00a0"'],
  ['a\u202eb"\u0000\u001b[2J', '"a\\u202eb\\"\\u0000\\u001b[2J"'],
  ['/.qory\ufe0f', '"/.qory\\ufe0f"'], ['\u3164', '"\\u3164"'], ['\ufffc', '"\\ufffc"'],
  ['\u034f\u{e0100}', '"\\u034f\\u{e0100}"'],
  ['\u3164'.repeat(80), `"${'\\u3164'.repeat(12)}..."`],
  ['x'.repeat(80), `"${'x'.repeat(80)}"`], ['x'.repeat(81), `"${'x'.repeat(77)}..."`],
  [`/${TOKEN}`, '"a path with a key in its name"'],
  [`${'x'.repeat(90)} ${TOKEN}`, '"a path with a key in its name"']];
const EXCLUDED = 'Remove this line from .git/info/exclude, then run the verb again.';
const exclude = (dir, text) => fs.writeFileSync(
  path.resolve(dir, sh(dir, 'rev-parse', '--git-path', 'info/exclude')), text);

for (const text of QORY_LINES) {
  test(`scope and freeze: ${JSON.stringify(text)} in .git/info/exclude is no finding`, () => {
    const dir = checkout();
    exclude(dir, text);
    write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
    const scope = call(dir, ['scope', 'deliverable:d-1']);
    assert.equal(scope.status, 0, scope.out);
    const freeze = call(dir, ['freeze', 'deliverable:d-1']);
    assert.equal(freeze.status, 0, freeze.out);
    assert.equal(sh(dir, 'show', '--name-only', '--format=', 'HEAD'), 'src/a.js');
  });
}

for (const [at, [text, shown]] of PATTERNS.entries()) {
  test(`scope and freeze: pattern ${at + 1}, ${shown}, in .git/info/exclude is red`, () => {
    const dir = checkout();
    const start = sh(dir, 'rev-parse', 'HEAD');
    exclude(dir, `${text}\n`);
    write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
    for (const verb of ['scope', 'freeze']) {
      const got = call(dir, [verb, 'deliverable:d-1']);
      assert.equal(got.status, 0, `${verb}: ${got.out}`);
      assert.deepEqual(got.lines.slice(0, 2), [EXCLUDED, `  ${shown}`], verb);
      assert.ok(!got.out.includes(TOKEN));
    }
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), start);
  });
}

test('scope: a line of 6 MB with a key in .git/info/exclude is the finding, masked', () => {
  const dir = checkout();
  exclude(dir, `sk-ant-${'x'.repeat(6 * 1024 * 1024)}\n`);
  const got = call(dir, ['scope', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), [EXCLUDED, '  "a path with a key in its name"']);
});

test('scope: the value of a secret variable in .git/info/exclude is masked', () => {
  const dir = checkout();
  const value = 'quiet-river-0123456';
  // The second value ends after the 80 characters that the finding shows.
  for (const secret of [value, `${value}/`.repeat(40)]) {
    exclude(dir, `docs/${secret}/\n`);
    const got = call(dir, ['scope', 'deliverable:d-1'], { env: { X_SECRET: secret } });
    assert.equal(got.status, 0, got.out);
    assert.deepEqual(got.lines.slice(0, 2), [EXCLUDED, '  "a path with a key in its name"']);
    assert.ok(!got.out.includes(value), got.out);
  }
});

test('freeze: keeps the skip-worktree mark of a path that a sparse checkout leaves out', () => {
  const dir = checkout();
  sh(dir, 'update-index', '--skip-worktree', 'qory.yaml');
  fs.rmSync(path.join(dir, 'qory.yaml'));
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const got = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.match(sh(dir, 'ls-files', '-v', 'qory.yaml'), /^S qory\.yaml$/);
  const after = call(dir, ['scope', 'deliverable:d-1']);
  assert.equal(after.status, 0, after.out);
  assert.equal(after.lines.at(-1), 'Passed: 0 changed paths in the files of d-1.');
});

test('freeze: a file over 16 MiB and a repository inside the checkout are findings', () => {
  const dir = checkout();
  write(dir, 'lib/big.bin', Buffer.alloc(16 * 1024 * 1024 + 1, 'a'));
  const big = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(big.status, 0, big.out);
  assert.equal(big.lines[0], 'Remove "lib/big.bin" from the change, or cut it: it is over 16 MiB.');
  fs.rmSync(path.join(dir, 'lib/big.bin'));
  const nested = path.join(dir, 'lib/sub');
  write(dir, 'lib/sub/x.js', 'exports.x = 1;\n');
  sh(nested, 'init', '-q');
  sh(nested, 'add', '-A');
  sh(nested, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'sub');
  const got = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Remove the repository "lib/sub" from the change, or end the step as failed.',
    '  freeze commits no repository inside the checkout, such as "lib/sub": the scan does not read ' +
      'the files of one.']);
});

test('scope: a file whose end-of-line filter changes it counts as unchanged', () => {
  const dir = checkout();
  write(dir, '.gitattributes', '*.txt text eol=crlf\n');
  write(dir, 'tool/x.txt', 'one\ntwo\n');
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'eol');
  write(dir, 'tool/x.txt', 'one\r\ntwo\r\n');
  sh(dir, 'update-index', '--assume-unchanged', 'tool/x.txt');
  const got = call(dir, ['scope', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
});

test('freeze: git\'s error line about a file with a key in its name shows no key', { skip: process.getuid && process.getuid() === 0 }, () => {
  const dir = checkout();
  write(dir, `lib/${TOKEN}.js`, 'exports.x = 1;\n');
  fs.chmodSync(path.join(dir, `lib/${TOKEN}.js`), 0o000);
  try {
    const got = call(dir, ['freeze', 'deliverable:d-1']);
    assert.equal(got.status, 3, got.out);
    assert.deepEqual(got.lines.slice(0, 2), ['Freeze the step again.',
      '  git add failed: its error line has a key, so the line is left out']);
    assert.ok(!got.out.includes(TOKEN) && !got.err.includes(TOKEN));
  } finally {
    fs.chmodSync(path.join(dir, `lib/${TOKEN}.js`), 0o644);
  }
});

test('secrets: each shape of Forager\'s masker and no false find on plain code', () => {
  for (const line of [`sk-ant-${'a'.repeat(20)}`, `gho_${'a'.repeat(36)}`, `github_pat_${'a'.repeat(20)}`,
    `AKIA${'A'.repeat(16)}`, `Authorization: Bearer ${'a'.repeat(20)}`]) {
    assert.ok(secrets.scanLine(line, []), line);
  }
  for (const line of ['const token = process.env.TOKEN;', 'Bearer ${token}', 'AKIA']) {
    assert.equal(secrets.scanLine(line, []), null, line);
  }
  assert.deepEqual(secrets.secretValues(bound({ A_TOKEN: 'short', C_SECRET: 'x'.repeat(12),
    PATH: 'y'.repeat(20) })), ['x'.repeat(12)]);
});

test('secrets: a value that starts with / is a key unless it is a path, and a key file counts by its values', () => {
  const file = path.join(tmp, 'service-key.json');
  fs.writeFileSync(file, '{\n  "private": "k3Yv4lu3Of4F1l3"\n}\n');
  const values = secrets.secretValues(bound({
    AWS_SECRET_ACCESS_KEY: '/wJalrXUtnFEMIK7MDENG',
    KEY_FILE: file,
    KEY_FOLDER: tmp,
  }));
  assert.ok(values.includes('/wJalrXUtnFEMIK7MDENG'));
  assert.ok(values.includes('k3Yv4lu3Of4F1l3'));
  assert.ok(!values.includes(file) && !values.includes(tmp));
  fs.writeFileSync(file, Buffer.alloc(64 * 1024 + 1, 'k'));
  assert.deepEqual(secrets.secretValues(bound({ KEY_FILE: file })), []);
  fs.writeFileSync(file, Buffer.from([0x6b, 0, 0x6b]));
  assert.deepEqual(secrets.secretValues(bound({ KEY_FILE: file })), []);
});

// ---- key shapes and credential names --------------------------------------------------------

const { LIBRARY: CORE } = require(path.join(MODULES,
  'core/skills/running-a-workflow/lib/registry.cjs'));
const keyShapes = require(path.join(SKILL, 'lib/key-shapes.cjs'));
const submission = require(path.join(SKILL, 'lib/submission-text.cjs'))(CORE);
const workflow = require(path.join(SKILL, 'workflow-checks.cjs'))(CORE);
// endIo returns io with what the end check of the module needs to read the stored lock and
// ledger, as the verb end gives it: the registry of the types, and a spawn that answers each
// pull with io.root, where index.json lists no artifact.
const endIo = (io) => ({ ...io, registry: () => ({ types: workflow.types }),
  spawn: (program, args) => {
    assert.deepEqual(args.slice(0, 2), ['artifact', 'pull']);
    fs.writeFileSync(path.join(io.root, 'index.json'), JSON.stringify({ artifacts: [] }));
    return { status: 0, stdout: `${io.root}${path.sep}\n`, stderr: '' };
  } });
const DEFAULT_SHAPES = JSON.parse(fs.readFileSync(keyShapes.DEFAULT_FILE, 'utf8')).shapes;

// harnessHome makes a new harness home with an inputs.json of qory and the JSON files of files,
// and returns it. Each call makes a new folder, so that no read of an earlier file is reused.
// qory writes qory.run_id, qory.harness_extensions, qory.start_commits,
// qory.start_artifacts and qory.credential_variables in every inputs.json, so the file has
// those of a run that a person starts with no work branch, on a runtime that names no
// credential variable and with no name that the deployment adds, unless qory sets them.
let homes = 0;
function harnessHome(qory, files = {}) {
  const dir = path.join(tmp, `home-${++homes}`);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run_1',
    harness_extensions: {}, start_commits: [], start_artifacts: '', credential_variables: [],
    ...qory } }));
  for (const [name, data] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), typeof data === 'string' ? data : JSON.stringify(data));
  }
  return dir;
}

// token returns count characters of the bytes of alphabet, in turn.
const token = (alphabet, count) => {
  const codes = keyShapes.alphabetOf(alphabet);
  return Array.from({ length: count }, (_, at) => String.fromCharCode(codes[at % codes.length]))
    .join('');
};
const sample = (shape, count) => `${shape.prefix}${shape.blank ? ' ' : ''}` +
  `${token(shape.alphabet, count)}`;

// A shape that only the file of the deployment has, and one with the longest name.
const ACME = { name: 'acme-deploy-key', prefix: 'acme_', any_case: false, blank: false,
  word_start: false, alphabet: 'a-f0-9', min: 12, max: 64 };
const LONG = { ...ACME, name: `long-${'n'.repeat(59)}`, prefix: 'lng_', alphabet: 'a-z', min: 8 };
const KIND = (name) => `a key of the shape ${name}`;

// keyFile returns a harness home whose qory.key_shapes is k.json, with the shapes of shapes.
const keyFile = (shapes) => harnessHome({ key_shapes: 'k.json' }, { 'k.json': { shapes } });

test('credential names: the floor and a list add prefixes and exact names', () => {
  // The floor: QORY_* is a prefix, GL_TOKEN and OPENAI_API_KEY exact names. PATH and
  // HTTPS_PROXY, of the names and patterns of Forager's list, are no credentials.
  assert.deepEqual(['QORY_X', 'GL_TOKEN', 'OPENAI_API_KEY', 'MY_GL_TOKEN', 'GL_TOKEN_FILE',
    'OPENAI_ORG', 'PATH', 'HTTPS_PROXY'].map((name) => secrets.runKey(name)),
  [true, true, true, false, false, false, false, false]);
  // The floor with the rows of software-factory, which add the prefixes of the agents' keys.
  const rows = runLists.credentialNames(bound({}), [path.join(MODULES, 'software-factory')]).names;
  assert.deepEqual(['GEMINI_X', 'GL_TOKEN', 'MY_GL_TOKEN', 'GL_TOKEN_FILE', 'OPENAI_ORG',
    'anthropic_base_url'].map((name) => secrets.runKey(name, rows)),
  [true, true, false, false, true, true]);
  // Without a harness home or a module folder, the rows of software-factory still apply.
  assert.equal(secrets.runKey('GEMINI_X', runLists.credentialNames(bound({})).names), true);
  // A list of the deployment adds ACME_*, and the floor stays without QORY_* in the list.
  const env = bound({}, harnessHome({ credential_variables: ['ACME_*', 'DEPLOY_NAME'] }));
  const { names } = runLists.credentialNames(env);
  assert.deepEqual(['ACME_KEY', 'DEPLOY_NAME', 'QORY_RUN_KEY', 'ACME'].map((name) =>
    secrets.runKey(name, names)), [true, true, true, false]);
  assert.equal(secrets.runKey('ACME_KEY'), false);
  // A module adds its names in credential-variables.json of its folder.
  const modules = path.join(tmp, `modules-${++homes}`, 'modules');
  for (const name of ['core', 'vendor']) {
    fs.mkdirSync(path.join(modules, name), { recursive: true });
  }
  fs.writeFileSync(path.join(modules, 'vendor', 'credential-variables.json'),
    JSON.stringify({ credential_variables: ['VENDOR_*'] }));
  const folders = workflow.preflight.moduleFolders({ plugin: path.join(modules, 'core') });
  assert.deepEqual(folders.map((one) => path.basename(one)), ['core', 'core', 'vendor']);
  assert.equal(secrets.runKey('VENDOR_SECRET',
    runLists.credentialNames(bound({}), folders).names), true);
  fs.writeFileSync(path.join(modules, 'vendor', 'credential-variables.json'),
    JSON.stringify({ credential_variables: ['*'] }));
  assert.deepEqual(runLists.credentialNames(bound({}), folders), { problem:
    ['Fix vendor/credential-variables.json.', '"*" is no variable name or prefix.'] });
});

test('credential names: the file of software-factory must be there, and is read once', () => {
  // A copy of the module without its credential-variables.json stops each read of the list.
  const real = path.join(MODULES, 'software-factory');
  const copy = path.join(tmp, `module-${++homes}`, 'software-factory');
  fs.cpSync(real, copy, { recursive: true,
    filter: (from) => from !== path.join(real, 'credential-variables.json') });
  const copied = require(path.join(copy, path.relative(real, SKILL), 'lib', 'run-lists.cjs'));
  assert.deepEqual(copied.credentialNames({}), { problem: ['Write software-factory/' +
    'credential-variables.json as {"credential_variables": [<name or prefix>, ...]}.'] });
  // A home whose modules/software-factory links to the module, and the plugin folder, which
  // is the module too, read its file once.
  const home = harnessHome({});
  fs.mkdirSync(path.join(home, 'modules'));
  fs.symlinkSync(real, path.join(home, 'modules', 'software-factory'));
  const reads = [];
  const readFileSync = fs.readFileSync;
  fs.readFileSync = (file, ...more) => {
    if (String(file).endsWith('credential-variables.json')) reads.push(file);
    return readFileSync(file, ...more);
  };
  try {
    const got = runLists.credentialNames(bound({}, home), [real]);
    assert.equal(secrets.runKey('GEMINI_X', got.names), true);
  } finally {
    fs.readFileSync = readFileSync;
  }
  assert.equal(reads.length, 1, reads.join(', '));
  // A skill that qory copies into the plugin folder of a home, which has no file of the
  // module: the copy of the module in the home above the skill gives the rows.
  const copiedSkill = (top) => {
    const skill = path.join(top, 'claude', 'plugin', 'skills', path.basename(SKILL));
    fs.cpSync(SKILL, skill, { recursive: true });
    return { plugin: path.join(top, 'claude', 'plugin'),
      lists: require(path.join(skill, 'lib', 'run-lists.cjs')) };
  };
  const copiedHome = path.join(tmp, `copied-${++homes}`);
  fs.mkdirSync(path.join(copiedHome, 'modules', 'core'), { recursive: true });
  fs.copyFileSync(path.join(MODULES, 'core', 'qory-module.yaml'),
    path.join(copiedHome, 'modules', 'core', 'qory-module.yaml'));
  fs.cpSync(real, path.join(copiedHome, 'modules', 'software-factory'), { recursive: true });
  const inHome = copiedSkill(copiedHome);
  for (const plugin of [null, inHome.plugin]) {
    const rows = inHome.lists.credentialNames(bound({}, null, inHome.lists), [], pluginHome,
      plugin);
    assert.equal(secrets.runKey('GEMINI_X', rows.names), true);
  }
  // A home in $QORY_HARNESS_HOME whose software-factory lists nothing changes nothing.
  const decoy = harnessHome({});
  fs.mkdirSync(path.join(decoy, 'modules', 'software-factory'), { recursive: true });
  fs.writeFileSync(path.join(decoy, 'modules', 'software-factory', 'credential-variables.json'),
    JSON.stringify({ credential_variables: [] }));
  const decoyed = inHome.lists.credentialNames(bound({ QORY_HARNESS_HOME: decoy }, null,
    inHome.lists), [], pluginHome, inHome.plugin);
  assert.equal(secrets.runKey('GEMINI_X', decoyed.names), true);
  // A copied skill with no home above it stops, also with a home in $QORY_HARNESS_HOME and a
  // plugin folder of the verb in a home.
  const homeless = copiedSkill(path.join(tmp, `homeless-${++homes}`));
  const stop = { problem: ['Run preflight in a session that qory launched: this checks.cjs is ' +
    'in no harness home.'] };
  for (const env of [{}, { QORY_HARNESS_HOME: copiedHome }]) {
    for (const plugin of [homeless.plugin, inHome.plugin]) {
      assert.deepEqual(homeless.lists.credentialNames(env, [], pluginHome, plugin), stop);
    }
    assert.deepEqual(homeless.lists.credentialNames(env), stop);
  }
  // The file qory-harness-home beside skills/ of the plugin folder, as qory writes it for the
  // copied skills of a walled Codex run, gives the home whose copy of the module has the rows.
  fs.writeFileSync(path.join(homeless.plugin, 'qory-harness-home'), `${copiedHome}\n`);
  const pointed = homeless.lists.credentialNames(bound({}, null, homeless.lists), [],
    pluginHome, homeless.plugin);
  assert.equal(secrets.runKey('GEMINI_X', pointed.names), true);
});

// composedHome composes a harness with qory, the binary that QORY names, as scripts/check.sh
// sets it, in a checkout that is a copy of this repository and extends its stack software,
// with the home in <root>/homes, outside the checkout. The modules lie in the checkout, so qory
// copies each module and skill into the home, as for a walled run or a hidden harness. It
// returns the home.
function composedHome(runtime) {
  const qory = process.env.QORY;
  assert.ok(qory, 'Set QORY to the qory binary, as scripts/check.sh does.');
  const root = path.join(tmp, `composed-${++homes}`);
  const checkout = path.join(root, 'checkout');
  fs.mkdirSync(checkout, { recursive: true });
  for (const name of ['qory.yaml', 'modules', 'stacks']) {
    fs.cpSync(path.join(__dirname, '..', name), path.join(checkout, name), { recursive: true });
  }
  const config = path.join(checkout, 'qory.yaml');
  fs.writeFileSync(config, fs.readFileSync(config, 'utf8').replace('stack: core}',
    'stack: software}'));
  const env = { ...process.env, HOME: root, XDG_CONFIG_HOME: root };
  childProcess.execFileSync('git', ['init', '-q'], { cwd: checkout, env });
  const homesFolder = path.join(root, 'homes');
  childProcess.execFileSync(qory, ['harness', 'compose', '--runtime', runtime, '--home',
    homesFolder], { cwd: checkout, env, stdio: 'pipe' });
  const [name] = fs.readdirSync(homesFolder).filter((one) => /^checkout-[0-9a-f]+$/.test(one));
  return path.join(homesFolder, name);
}

test('credential names: a copied skill finds its home in each layout, up to six folders up', () => {
  const skill = path.join('skills', path.basename(SKILL));
  const listsOf = (plugin) => require(path.join(plugin, skill, 'lib', 'run-lists.cjs'));
  // A real compose of Codex and of Copilot copies the skill into the home: the real path of
  // the skill of the plugin folder is in the home, not in the source of the module.
  for (const [runtime, place] of [['codex', 'codex'],
    ['copilot', path.join('copilot', 'workspace', '.github')]]) {
    const home = composedHome(runtime);
    const plugin = path.join(home, place);
    assert.ok(fs.existsSync(path.join(plugin, skill, 'lib', 'run-lists.cjs')), runtime);
    assert.ok(fs.realpathSync(path.join(plugin, skill)).startsWith(`${home}${path.sep}`), runtime);
    const lists = listsOf(plugin);
    const got = lists.credentialNames(bound({}, null, lists), [], pluginHome, plugin);
    assert.equal(secrets.runKey('GEMINI_X', got.names), true, runtime);
  }
  // A home with core's manifest and a list of software-factory, and a copied skill whose plugin
  // folder is 6 folders below it, or 7.
  const home = path.join(tmp, `levels-${++homes}`);
  fs.mkdirSync(path.join(home, 'modules', 'core'), { recursive: true });
  fs.copyFileSync(path.join(MODULES, 'core', 'qory-module.yaml'),
    path.join(home, 'modules', 'core', 'qory-module.yaml'));
  const at = (depth) => {
    const parts = Array.from({ length: depth }, (_, one) => `d${depth}-${one}`);
    const plugin = path.join(home, ...parts);
    fs.cpSync(SKILL, path.join(plugin, skill), { recursive: true });
    return { plugin, lists: listsOf(plugin) };
  };
  const six = at(6);
  const seven = at(7);
  // The home is found, but its modules/software-factory has no list: the stop names the file.
  fs.mkdirSync(path.join(home, 'modules', 'software-factory'));
  assert.deepEqual(six.lists.credentialNames({}, [], pluginHome, six.plugin), { problem: [
    'Write software-factory/credential-variables.json as {"credential_variables": ' +
      '[<name or prefix>, ...]}.'] });
  fs.copyFileSync(path.join(MODULES, 'software-factory', 'credential-variables.json'),
    path.join(home, 'modules', 'software-factory', 'credential-variables.json'));
  assert.equal(secrets.runKey('GEMINI_X',
    six.lists.credentialNames(bound({}, null, six.lists), [], pluginHome,
      six.plugin).names), true);
  // The modules of the home of the copy add their names with no plugin folder of the verb, or
  // with one in another home: the rows are those of both homes.
  fs.mkdirSync(path.join(home, 'modules', 'vendor'));
  fs.writeFileSync(path.join(home, 'modules', 'vendor', 'credential-variables.json'),
    JSON.stringify({ credential_variables: ['ACME_*'] }));
  for (const plugin of [null, path.join(composedHome('codex'), 'codex')]) {
    const both = six.lists.credentialNames(bound({}, null, six.lists), [], pluginHome, plugin);
    assert.equal(secrets.runKey('ACME_KEY', both.names), true, String(plugin));
    assert.equal(secrets.runKey('GEMINI_X', both.names), true, String(plugin));
  }
  assert.deepEqual(seven.lists.credentialNames({}, [], pluginHome, seven.plugin),
    { problem: [runLists.NO_HOME] });
});

test('credential names: a name matches an entry in any case, as Forager matches it', () => {
  // Forager's Matches, at the version that qory pins, upper-cases the entries and the name
  // (forager session/internal/variables/variables.go:518-539), and its test
  // (variables_test.go:423-431) has, for the entries EXACT and PRE*, these results.
  const forager = { EXACT: true, exact: true, EXACTLY: false, PRE: true, PREFIX: true,
    XPRE: false };
  for (const [name, denied] of Object.entries(forager)) {
    assert.equal(secrets.runKey(name, ['EXACT', 'PRE*']), denied, name);
  }
  // An entry in lower case matches too, as a list of the deployment may write it.
  assert.equal(secrets.runKey('ACME_KEY', ['acme_*']), true);
  assert.equal(secrets.runKey('DEPLOY_NAME', ['deploy_name']), true);
  assert.deepEqual(['gh_token', 'Qory_Run_Key', 'openai_api_key'].map((name) =>
    secrets.runKey(name)), [true, true, true]);
});

test('credential names: the floor is three parts of denied-variables.json', () => {
  const data = JSON.parse(fs.readFileSync(runLists.FLOOR_FILE, 'utf8'));
  // The copy of Forager's list keeps QORY_* in its patterns, which the floor takes from it.
  assert.ok(data.patterns.includes('QORY_*'), 'denied-variables.json has no QORY_* in patterns');
  assert.deepEqual(runLists.FLOOR, [...data.forge_tokens, ...data.model_keys, 'QORY_*']);
  assert.deepEqual(runLists.floorOf(data), runLists.FLOOR);
  const fault = (words) => ({ message: 'Fix denied-variables.json of ' +
    `running-a-software-workflow: ${words}.` });
  const without = { ...data, patterns: data.patterns.filter((one) => one !== 'QORY_*') };
  assert.throws(() => runLists.floorOf(without), fault('its patterns have no QORY_*'));
  assert.throws(() => runLists.floorOf({ ...data, model_keys: null }),
    fault('model_keys is no list'));
  assert.throws(() => runLists.floorOf(null), fault('forge_tokens is no list'));
  assert.throws(() => runLists.floorOf({ ...data, forge_tokens: ['*_TOKEN'] }),
    { message: 'Fix denied-variables.json of running-a-software-workflow.\n"*_TOKEN" is no ' +
      'variable name or prefix.' });
});

test('credential names: a composed home adds the file of each module that it links', () => {
  // qory links each module of the harness at <home>/modules/<name>, and the home is the one
  // that pluginHome finds above the plugin folder.
  const source = path.join(tmp, `source-${++homes}`);
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'credential-variables.json'),
    JSON.stringify({ credential_variables: ['RUNTIME_*'] }));
  const home = harnessHome({});
  fs.mkdirSync(path.join(home, 'modules', 'core'), { recursive: true });
  fs.copyFileSync(path.join(MODULES, 'core', 'qory-module.yaml'),
    path.join(home, 'modules', 'core', 'qory-module.yaml'));
  fs.symlinkSync(source, path.join(home, 'modules', 'runtime'));
  const plugin = path.join(home, 'claude', 'plugin');
  fs.mkdirSync(plugin, { recursive: true });
  const { names } = runLists.credentialNames(bound({}), [], pluginHome, plugin);
  assert.equal(secrets.runKey('RUNTIME_KEY', names), true);
  // $QORY_HARNESS_HOME gives no module.
  assert.equal(secrets.runKey('RUNTIME_KEY',
    runLists.credentialNames(bound({ QORY_HARNESS_HOME: home }), [], pluginHome).names), false);
  fs.writeFileSync(path.join(source, 'credential-variables.json'), '{');
  assert.deepEqual(runLists.credentialNames(bound({}), [], pluginHome, plugin), { problem:
    ['Write runtime/credential-variables.json as {"credential_variables": [<name or prefix>, ' +
      '...]}.'] });
});

test('credential names: an entry that is no name or prefix, such as *, is a problem', () => {
  for (const [entry, shown] of [['*', '"*"'], ['ACME-*', '"ACME-*"'], ['1_KEY', '"1_KEY"'],
    ['A*B', '"A*B"'], [42, '42']]) {
    const env = bound({}, harnessHome({ credential_variables: ['ACME_*', entry] }));
    assert.deepEqual(runLists.credentialNames(env), { problem:
      ['Fix qory.credential_variables in inputs.json.',
        `${shown} is no variable name or prefix.`] });
  }
});

test('key shapes: each default shape finds a token of min characters and none of min - 1', () => {
  assert.equal(keyShapes.DEFAULT.length, DEFAULT_SHAPES.length);
  DEFAULT_SHAPES.forEach((shape, at) => {
    const { pattern, kind } = keyShapes.DEFAULT[at];
    assert.equal(kind, KIND(shape.name));
    assert.ok(pattern.test(sample(shape, shape.min)), shape.name);
    assert.ok(!pattern.test(sample(shape, shape.min - 1)), shape.name);
  });
  // The default list passes the rules of a list, and a file may not repeat a default name.
  assert.equal(keyShapes.faultOf({ shapes: DEFAULT_SHAPES }, false), null);
  assert.equal(keyShapes.faultOf({ shapes: DEFAULT_SHAPES }), '#/shapes/0/name');
});

test('key shapes: any_case folds the prefix only, and the alphabet is literal bytes', () => {
  assert.equal(secrets.scanLine(`Authorization: bEaReR ${'a'.repeat(16)}`, []),
    KIND('http-bearer-token'));
  const caps = keyShapes.compile({ name: 'caps', prefix: 'cap_', any_case: true, blank: false,
    word_start: false, alphabet: 'A-Z', min: 4, max: 8 }).pattern;
  assert.deepEqual(['CAP_ABCD', 'cAp_ABCD', 'cap_abcd'].map((line) => caps.test(line)),
    [true, true, false]);
  // ] and \ are characters of the alphabet, and . of the prefix is a dot.
  const odd = keyShapes.compile({ name: 'odd', prefix: 'a.b', any_case: false, blank: false,
    word_start: false, alphabet: ']\\', min: 3, max: 8 });
  assert.deepEqual(['a.b]\\]', 'a.b\\\\\\', 'axb]]]', 'a.b]a]', 'a.b-]\\'].map((line) =>
    odd.pattern.test(line)), [true, true, false, false, false]);
});

test('key shapes: an alphabet has Forager\'s form of ranges and single characters', () => {
  assert.deepEqual(keyShapes.alphabetOf('a-c_-'), [45, 95, 97, 98, 99]);
  assert.deepEqual(keyShapes.alphabetOf('a-'), [45, 97]);
  // A reversed range, a range that ends in -, a - before the end, a space, a byte that is no
  // printable ASCII, and an empty alphabet are no alphabet.
  for (const text of ['z-a', 'a--', '!--', '-a', 'a-b-c', 'a b', 'aé', '']) {
    assert.equal(keyShapes.alphabetOf(text), null, JSON.stringify(text));
  }
});

test('key shapes: the scan finds a shape of the file and every default shape', () => {
  const values = secrets.secretValues(bound({}, keyFile([ACME])));
  assert.equal(values.shapes.length, keyShapes.DEFAULT.length + 1);
  assert.equal(secrets.scanLine(`id acme_${'0a'.repeat(6)}`, values), KIND('acme-deploy-key'));
  assert.equal(secrets.scanLine(`id ${TOKEN}`, values), KIND('github-personal-access-token'));
  assert.equal(secrets.scanLine(`id acme_${'0a'.repeat(6)}`, []), null);
});

test('key shapes: today\'s shapes of the scan and of the pull request text are all found', () => {
  const kinds = [
    // lib/secrets.cjs before the key shapes became data.
    `sk-ant-${token('A-Za-z0-9_-', 16)}`, ...['p', 'o', 'u', 's', 'r'].map((one) =>
      `gh${one}_${token('A-Za-z0-9', 36)}`), `github_pat_${token('A-Za-z0-9_-', 16)}`,
    `AKIA${token('A-Z0-9', 16)}`, `ASIA${token('A-Z0-9', 16)}`,
    `bearer\t${token('A-Za-z0-9._~+/=-', 16)}`, `BEARER  ${token('A-Za-z0-9._~+/=-', 16)}`,
    '-----BEGIN RSA PRIVATE KEY-----', '-----BEGIN OPENSSH PRIVATE KEY-----',
    // lib/submission-text.cjs before it read the key shapes.
    '-----BEGIN PRIVATE KEY-----', `github_pat_${token('A-Za-z0-9_', 22)}`,
    `glpat-${token('A-Za-z0-9_-', 20)}`, ...['a', 'b', 'p', 'r', 's'].map((one) =>
      `xox${one}-${token('A-Za-z0-9-', 10)}`), `sk-${token('A-Za-z0-9_-', 20)}`,
  ];
  for (const line of kinds) {
    assert.ok(secrets.scanLine(line, []), line);
    assert.ok(secrets.keyKind(line, bound({})).kind, line);
  }
});

test('key shapes: word_start finds the generic sk- key only where a word starts', () => {
  const kind = KIND('sk-api-key');
  assert.equal(secrets.scanLine('const step = "task-runner-configuration";', []), null);
  assert.equal(secrets.scanLine('step task-runner-configuration-for-the-build', []), null);
  assert.equal(secrets.scanLine(`x sk-${'a'.repeat(20)}`, []), kind);
  assert.equal(secrets.scanLine(`sk-${'a'.repeat(20)}`, []), kind);
  assert.equal(secrets.scanLine(`_sk-${'a'.repeat(20)}`, []), null);
  // The end of an escape is a word start too: \n, \t, \x3d and %3D in an escaped text.
  for (const before of ['\\n', '\\t', '\n', '=', '\\x3d', 'api_key%3D', '\\u003d']) {
    assert.equal(secrets.scanLine(`${before}sk-${'a'.repeat(20)}`, []), kind, before);
  }
  // So is \ and 1 to 4 octal digits, of any value, as a C string or printf writes " as \42.
  for (const before of ['\\42', '\\0042', '\\400', 'x\\7', 'x\\377']) {
    assert.equal(secrets.scanLine(`${before}sk-${'a'.repeat(20)}`, []), kind, before);
  }
  // A digit that is no octal one, a fifth octal digit and a letter before sk- are no start.
  for (const before of ['\\9', '\\00042', '\\048', 'x', '\\0/2', '0042']) {
    assert.equal(secrets.scanLine(`${before}sk-${'a'.repeat(20)}`, []), null, before);
  }
  assert.deepEqual(DEFAULT_SHAPES.filter((shape) => shape.word_start).map((shape) => shape.prefix),
    ['sk-']);
});

test('repository settings: a schema loads with $id as text, and no other $id', () => {
  const file = path.join(tmp, `schema-${++homes}.json`);
  fs.writeFileSync(file,
    JSON.stringify({ $id: 'https://example.com/a.schema.json', type: 'object' }));
  assert.equal(extensions.loadSchema(file).schema.$id, 'https://example.com/a.schema.json');
  fs.writeFileSync(file, JSON.stringify({ $id: 1, type: 'object' }));
  assert.throws(() => extensions.loadSchema(file), /write \$id at # as text/);
});

test('key shapes: a file passes the rules of Forager\'s mask.Merge, or is one end finding', () => {
  const end = (home, extra = {}) => workflow.end(endIo({ cwd: tmp, root: harnessHome({}),
    failed: 0, plugin: pluginIn(home), env: { ...extra } }));
  const fix = 'Start the run again with qory, which writes key-shapes.json: the scan for keys ' +
    'cannot run.';
  const at = (pointer) => `"k.json", which fails key-shapes.schema.json at ${pointer}`;
  // A prefix whose bytes are all in the alphabet can occur inside the token.
  const recurs = { ...ACME, prefix: 'abc', alphabet: 'a-z', max: 257 };
  const many = (count) => Array.from({ length: count }, (_, one) => ({ ...ACME,
    name: `acme-${one}` }));
  const linked = harnessHome({ key_shapes: 'k.json' });
  fs.writeFileSync(path.join(linked, 'real.json'), JSON.stringify({ shapes: [ACME] }));
  fs.symlinkSync(path.join(linked, 'real.json'), path.join(linked, 'k.json'));
  const large = harnessHome({ key_shapes: 'k.json' }, { 'k.json':
    `${JSON.stringify({ shapes: [ACME] })}${' '.repeat(keyShapes.MAX_FILE)}` });
  const cases = [
    [harnessHome({ key_shapes: 'missing.json' }), '"missing.json", which is missing'],
    [harnessHome({ key_shapes: 'k.json' }, { 'k.json': '{' }), '"k.json", which cannot be read'],
    [linked, '"k.json", which cannot be read'],
    [large, '"k.json", which cannot be read'],
    [keyFile([{ name: 'x' }]), at('#/shapes/0/prefix')],
    [keyFile([{ ...ACME, more: 1 }]), at('#/shapes/0')],
    // word_start is required, as in each shape of Forager's contract.
    [keyFile([Object.fromEntries(Object.entries(ACME).filter(([key]) => key !== 'word_start'))]),
      at('#/shapes/0/word_start')],
    [keyFile([]), at('#/shapes')],
    [keyFile([{ ...ACME, min: 7 }]), at('#/shapes/0/min')],
    [keyFile([{ ...ACME, name: 'Acme' }]), at('#/shapes/0/name')],
    [keyFile([ACME, ACME]), at('#/shapes/1/name')],
    [keyFile([{ ...ACME, name: 'anthropic-key' }]), at('#/shapes/0/name')],
    [keyFile([{ ...ACME, name: `${LONG.name}n` }]), at('#/shapes/0/name')],
    [keyFile([{ ...ACME, prefix: 'p'.repeat(65) }]), at('#/shapes/0/prefix')],
    [keyFile([{ ...ACME, alphabet: 'f-a' }]), at('#/shapes/0/alphabet')],
    [keyFile([{ ...ACME, alphabet: '-a' }]), at('#/shapes/0/alphabet')],
    [keyFile([{ ...ACME, min: 70 }]), at('#/shapes/0/max')],
    [keyFile([recurs]), at('#/shapes/0/max')],
    [keyFile([{ ...recurs, prefix: 'ABC', any_case: true }]), at('#/shapes/0/max')],
    [keyFile(many(64 - DEFAULT_SHAPES.length + 1)), at('#/shapes')],
  ];
  for (const [home, why] of cases) {
    const found = end(home);
    assert.equal(found.length, 1, why);
    assert.equal(found[0].line, `${fix}\nqory.key_shapes in inputs.json is set to ${why}.`);
    assert.equal(found[0].point, 'The run could not check its changes for keys, because its ' +
      'list of key patterns is missing or broken.');
  }
  // Files that pass, and no field, are no finding, also in a run: the longest name and prefix,
  // a max over 256 with blank or with a prefix byte outside the alphabet, and 64 shapes.
  for (const shapes of [[LONG], [{ ...ACME, prefix: 'p'.repeat(64) }], [{ ...recurs,
    blank: true }], [{ ...recurs, prefix: 'ABC' }], [{ ...ACME, max: 4096 }],
  many(64 - DEFAULT_SHAPES.length)]) {
    assert.deepEqual(end(keyFile(shapes)), [], JSON.stringify(shapes[0]));
  }
  assert.deepEqual(end(harnessHome({}), { QORY_RUN_ID: 'run-1' }), []);
  // A value that is no file name is a fault of inputs.json.
  const inputsFix = 'Start the run again with qory, which writes inputs.json: the run\'s lists ' +
    'cannot be read.';
  for (const [value, shown] of [['../k.json', '"../k.json"'], [42, '42'], ['..', '".."']]) {
    assert.deepEqual(end(harnessHome({ key_shapes: value })).map((one) => one.line),
      [`${inputsFix}\nqory.key_shapes in inputs.json is set to ${shown}, which is no file name.`]);
  }
  // A line that only shows a path stops too, with the fix and the cause, so that it never
  // shows a path with fewer shapes than the deployment set.
  assert.throws(() => secrets.secretValues(bound({}, cases[0][0])),
    { message: fix, more: ['qory.key_shapes in inputs.json is set to "missing.json", which ' +
      'is missing.'] });
});

test('key shapes: the point of the end check passes the check of points', () => {
  const [found] = workflow.end(endIo({ cwd: tmp, root: harnessHome({}), failed: 0,
    plugin: pluginIn(harnessHome({ key_shapes: 'missing.json' })), env: {} }));
  const dir = path.join(tmp, `points-${++homes}`);
  fs.mkdirSync(dir);
  const file = path.join(dir, 'points.json');
  fs.writeFileSync(file, JSON.stringify([{ action: 'run_again', text: found.point }]));
  const checked = call(dir, ['check', 'points', file], { artifacts: [dir] });
  assert.equal(checked.status, 0, checked.out + checked.err);
  assert.match(checked.err + checked.out, /0 findings\./);
});

test('key shapes: a broken list is the only end finding, before the changes left', () => {
  const dir = checkout();
  fs.writeFileSync(path.join(dir, 'src/a.js'), 'exports.add = (a, b) => b + a;\n');
  const inputs = inputsFile({ qory: {} });
  fs.writeFileSync(path.join(path.dirname(inputs), 'outputs.json'),
    JSON.stringify([{ type: 'pull-request', required: true, schema: null }]));
  const end = (home) => workflow.end(endIo({ cwd: dir, root: harnessHome({}), failed: 0,
    inputs, plugin: pluginIn(home), env: { ...ENV } }));
  // With a list that works, the change of the writable checkout is the finding.
  const left = end(harnessHome({}));
  assert.equal(left.length, 1);
  assert.match(left[0].line, /\nNot committed: src\/a\.js \(1 in all\)$/);
  // With a broken list, the key-pattern point is the only one, with no Not committed line.
  const found = end(harnessHome({ key_shapes: 'missing.json' }));
  assert.deepEqual(found.map((one) => one.point), ['The run could not check its changes for ' +
    'keys, because its list of key patterns is missing or broken.']);
  assert.doesNotMatch(found[0].line, /Not committed/);
});

test('run lists: an inputs.json that is a link, too large or no JSON stops each read', () => {
  const fix = 'Start the run again with qory, which writes inputs.json: the run\'s lists cannot ' +
    'be read.';
  const linked = harnessHome({});
  fs.writeFileSync(path.join(linked, 'real.json'),
    JSON.stringify({ qory: { key_shapes: 'k.json' } }));
  fs.renameSync(path.join(linked, 'inputs.json'), path.join(linked, 'old.json'));
  fs.symlinkSync(path.join(linked, 'real.json'), path.join(linked, 'inputs.json'));
  const large = harnessHome({});
  fs.writeFileSync(path.join(large, 'inputs.json'),
    `{"qory": {}}${' '.repeat(runLists.MAX_INPUTS)}`);
  const folder = harnessHome({});
  fs.renameSync(path.join(folder, 'inputs.json'), path.join(folder, 'old.json'));
  fs.mkdirSync(path.join(folder, 'inputs.json'));
  // A file that the session cannot read, which root still reads.
  const unreadable = harnessHome({});
  fs.chmodSync(path.join(unreadable, 'inputs.json'), 0o200);
  const asRoot = process.getuid && process.getuid() === 0;
  const where = (cause) => `$QORY_HARNESS_HOME/inputs.json ${cause}.`;
  for (const [home, line] of [[linked, where('is a link')], [large, where('has more than 16 MB')],
    [harnessHome({}, { 'inputs.json': '{' }), where('is no JSON')],
    [folder, where('is no regular file')],
    ...(asRoot ? [] : [[unreadable, where('cannot be read: EACCES')]]),
    [harnessHome({}, { 'inputs.json': '[1]' }), where('is not a JSON object')],
    [harnessHome({}, { 'inputs.json': 'null' }), where('is not a JSON object')],
    ...[['5', 'a number'], ['null', 'null'], ['[]', 'a list']].map(([value, kind]) => [
      harnessHome({}, { 'inputs.json': `{"qory": ${value}}` }),
      `qory in inputs.json is ${kind}, not a map.`])]) {
    const env = bound({}, home);
    const problem = [fix, line];
    assert.deepEqual(runLists.member(env, 'key_shapes'), { problem });
    assert.deepEqual(keyShapes.load(env), { shapes: keyShapes.DEFAULT, problem });
    assert.deepEqual(runLists.credentialNames(env), { problem });
    assert.throws(() => secrets.secretValues(env), (error) => {
      assert.ok(error instanceof CORE.Missing, error.stack);
      assert.deepEqual([error.message, ...error.more], problem);
      return true;
    });
    assert.deepEqual(secrets.keyKind('text', env), { kind: null, problem });
  }
  // No inputs.json, or no member, keeps the defaults with no problem.
  for (const env of [bound({}), bound({}, path.join(tmp, 'no-home')), bound({}, harnessHome({})),
    bound({}, 'relative/home'), bound({}, harnessHome({}, { 'inputs.json': '{}' }))]) {
    assert.deepEqual(runLists.member(env, 'key_shapes'), { none: true });
    assert.deepEqual(keyShapes.load(env), { shapes: keyShapes.DEFAULT, problem: null });
    assert.deepEqual(runLists.credentialNames(env), { names: [...runLists.FLOOR, 'ANTHROPIC_*',
      'CLAUDE_*', 'OPENAI_*', 'CODEX_*', 'GEMINI_*'] });
    assert.equal(secrets.secretValues(env).problem, null);
  }
});

test('run lists: the home bound to the env gives the lists, and $QORY_HARNESS_HOME none', () => {
  // The home of the verb lists DEPLOY_* and a key shape. A decoy home lists nothing, and its
  // file of key shapes is missing.
  const home = harnessHome({ credential_variables: ['DEPLOY_*'], key_shapes: 'k.json' },
    { 'k.json': { shapes: [ACME] } });
  const decoy = harnessHome({ credential_variables: [], key_shapes: 'missing.json' });
  const bare = path.join(tmp, `bare-${++homes}`);
  fs.mkdirSync(bare);
  const listed = (env) => ({
    deploy: secrets.runKey('DEPLOY_KEY', runLists.credentialNames(env).names),
    shapes: secrets.secretValues(env).shapes.length,
  });
  const full = { deploy: true, shapes: keyShapes.DEFAULT.length + 1 };
  const none = { deploy: false, shapes: keyShapes.DEFAULT.length };
  const before = process.env.QORY_HARNESS_HOME;
  const setVariable = (value) => {
    if (value === undefined) delete process.env.QORY_HARNESS_HOME;
    else process.env.QORY_HARNESS_HOME = value;
  };
  try {
    // A decoy, an empty value or the home with the lists, in the env passed and in
    // process.env, changes no list: the bound home gives them, and no home or a home with no
    // inputs.json gives none.
    for (const variable of [undefined, decoy, '', home]) {
      setVariable(variable);
      for (const passed of [undefined, decoy, '', home]) {
        const env = () => (passed === undefined ? {} : { QORY_HARNESS_HOME: passed });
        const what = `variable ${variable}, passed ${passed}`;
        assert.deepEqual(listed(bound(env(), home)), full, what);
        assert.deepEqual(listed(bound(env(), null)), none, what);
        assert.deepEqual(listed(bound(env(), bare)), none, what);
      }
    }
  } finally {
    setVariable(before);
  }
});

test('workflow checks: a wrapped type reads process.yaml for maxBytes only when asked', () => {
  // A copy of the skill in a plugin folder with no process.yaml above it: the size limits
  // cannot be read, so a copy of a type that read its maxBytes at load would throw there,
  // and the registry would not load.
  const plugin = path.join(tmp, `no-process-${++homes}`);
  const skill = path.join(plugin, 'skills', path.basename(SKILL));
  fs.cpSync(SKILL, skill, { recursive: true });
  const loaded = require(path.join(skill, 'workflow-checks.cjs'))(CORE);
  const def = loaded.types.find((one) => one.type === 'pull-request');
  assert.equal(typeof Object.getOwnPropertyDescriptor(def, 'maxBytes').get, 'function');
  assert.throws(() => def.maxBytes, { fault: 'harness',
    message: 'Compose the harness with qory again: process.yaml cannot be read.',
    more: [`${path.join(plugin, 'process.yaml')} cannot be read.`] });
  // In this tree, the getter reads the limit of process.yaml.
  const here = workflow.types.find((one) => one.type === 'pull-request');
  assert.equal(typeof here.maxBytes, 'number');
});

test('run lists: a read with an env that no call bound is a fault of the harness', () => {
  const fault = 'Fix the call that reads the lists of the run: bind the env of the verb with ' +
    'bindHome first.';
  const home = harnessHome({ credential_variables: ['DEPLOY_*'] });
  const plain = (error) => {
    assert.equal(error.constructor, Error, error.stack);
    assert.equal(error.message, fault);
    return true;
  };
  for (const env of [{}, { QORY_HARNESS_HOME: home }, undefined, null]) {
    for (const read of [() => runLists.member(env, 'key_shapes'), () => keyShapes.load(env),
      () => runLists.credentialNames(env), () => secrets.secretValues(env),
      () => secrets.scanValues(env), () => secrets.keyKind('text', env)]) {
      assert.throws(read, plain);
    }
  }
  // A copy of a bound env is another object, which no call bound.
  const env = bound({}, home);
  assert.equal(secrets.runKey('DEPLOY_KEY', runLists.credentialNames(env).names), true);
  assert.throws(() => runLists.credentialNames({ ...env }), plain);
  assert.throws(() => runLists.bindHome(undefined, home),
    { message: 'Fix the call of bindHome: give the env object of the verb.' });
});

test('key shapes: scope and freeze stop on a qory.key_shapes whose file cannot be used', () => {
  const dir = checkout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const env = { plugin: pluginIn(harnessHome({ key_shapes: 'missing.json' })) };
  const lines = ['Start the run again with qory, which writes key-shapes.json: the scan for keys ' +
    'cannot run.', '  qory.key_shapes in inputs.json is set to "missing.json", which is missing.'];
  const frozen = call(dir, ['freeze', 'deliverable:d-1', '--base', head,
    ...inputsOf(env.plugin)], env);
  assert.equal(frozen.status, 3, frozen.out);
  assert.deepEqual(frozen.lines.slice(0, 2), lines);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  const scoped = call(dir, ['scope', 'deliverable:d-1', '--base', head, ...inputsOf(env.plugin)],
    env);
  assert.equal(scoped.status, 3, scoped.out);
  assert.deepEqual(scoped.lines.slice(0, 2), lines);
  // Without --base, scope scans no commit and stops too.
  const bare = call(dir, ['scope', 'deliverable:d-1', ...inputsOf(env.plugin)], env);
  assert.equal(bare.status, 3, bare.out);
  assert.deepEqual(bare.lines.slice(0, 2), lines);
  // With the file, freeze commits.
  const good = { plugin: pluginIn(keyFile([ACME])) };
  assert.equal(call(dir, ['scope', 'deliverable:d-1', ...inputsOf(good.plugin)], good).status,
    0);
  assert.equal(call(dir, ['freeze', 'deliverable:d-1', '--base', head,
    ...inputsOf(good.plugin)], good).status, 0);
});

test('key shapes: freeze puts a long shape name on the line after the fix', () => {
  const dir = checkout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', `exports.add = (a, b) => a + b;\nexports.k = 'acme_${'0a'.repeat(6)}';\n`);
  write(dir, 'lib/k.js', `exports.k = 'lng_${'q'.repeat(8)}';\n`);
  sh(dir, 'add', 'lib/k.js');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m',
    `agent lng_${'q'.repeat(8)}`);
  const plugin = pluginIn(keyFile([ACME, LONG]));
  const got = call(dir, ['freeze', 'deliverable:d-1', '--base', head, ...inputsOf(plugin)],
    { plugin });
  assert.equal(got.status, 0, got.out);
  const short = sh(dir, 'rev-parse', 'HEAD').slice(0, 12);
  assert.deepEqual(got.lines, [
    `Rewrite the message and headers of commit ${short} without a key.`,
    `  The key has the shape ${LONG.name}.`,
    `Rewrite commit ${short} without a key in "lib/k.js", line 1.`,
    `  The key has the shape ${LONG.name}.`,
    'Remove a key of the shape acme-deploy-key from "src/a.js", line 2, then freeze again.',
    'Froze nothing: the scan for keys has 3 findings.',
  ]);
});

test('key shapes: a run without qory.key_shapes prints no warning and scans', () => {
  const dir = checkout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  for (const name of ['b', 'c']) {
    write(dir, `lib/${name}.js`, `exports.${name} = 1;\n`);
    sh(dir, 'add', `lib/${name}.js`);
    sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', name);
  }
  write(dir, 'src/a.js', `exports.add = (a, b) => a + b;\nexports.k = '${TOKEN}';\n`);
  const plugin = pluginIn(harnessHome({}));
  const got = call(dir, ['freeze', 'deliverable:d-1', '--base', head, ...inputsOf(plugin)],
    { plugin, env: { QORY_RUN_ID: 'run-1' } });
  assert.equal(got.status, 0, got.out);
  assert.equal(got.err.includes('Warning:'), false, got.err);
  assert.equal(got.lines.at(-1), 'Froze nothing: the scan for keys has 1 finding.');
  // A broken inputs.json stops freeze before the scan, with the fix and the cause.
  const broken = call(dir, ['freeze', 'deliverable:d-1', '--base', head],
    { plugin: pluginIn(harnessHome({}, { 'inputs.json': '{' })) });
  assert.equal(broken.status, 3, broken.out);
  assert.deepEqual(broken.lines.slice(0, 2), ['Start the run again with qory, which writes ' +
    'inputs.json: the run\'s lists cannot be read.',
  '  $QORY_HARNESS_HOME/inputs.json is no JSON.']);
});

test('a home inputs.json that the reader of the lists cannot read: every verb prints its line',
  () => {
    // Catches: a verb that reads the file with another reader first, and prints another fix
    // for the same file, such as "Restore $QORY_HARNESS_HOME/inputs.json as qory wrote it".
    const dir = lockedCheckout();
    const head = sh(dir, 'rev-parse', 'HEAD');
    const root = path.join(dir, '.qory/artifacts');
    const verbs = [['freeze', 'deliverable:d-1', '--base', head], ['scope', 'deliverable:d-1'],
      ['run', 'lint'], ['run', 'locked'], ['changes'], ['matrix', '--version', '1'],
      ['lock', path.join(root, 'acceptance-lock/main/v1/acceptance-lock.json')],
      ['lock', '--verify'], ['end', root], ['notes', 'code-reviewer'],
      ['step', 'begin', 'deliverable:d-1', 'implement-plan', 'src/a.js']];
    const broken = [['{', 'is no JSON'], ['[]', 'is not a JSON object']];
    for (const [text, cause] of broken) {
      const plugin = pluginIn(harnessHome({}, { 'inputs.json': text }));
      for (const argv of verbs) {
        const got = call(dir, argv, { plugin });
        assert.equal(got.status, 3, `${argv.join(' ')}: ${got.out}`);
        assert.deepEqual(got.lines.slice(0, 2), ['Start the run again with qory, which writes ' +
          'inputs.json: the run\'s lists cannot be read.',
        `  $QORY_HARNESS_HOME/inputs.json ${cause}.`], argv.join(' '));
      }
    }
    // A file that the reader reads, with no qory.run_id, keeps the fix of the run ID.
    const plugin = pluginIn(harnessHome({}, { 'inputs.json': '{"qory": {}}' }));
    const freeze = call(dir, ['freeze', 'deliverable:d-1', '--base', head], { plugin });
    assert.equal(freeze.lines[0], 'Restore $QORY_HARNESS_HOME/inputs.json as qory wrote it, then ' +
      'freeze again.', freeze.out);
});

test('submission text: one finding per member, with the key shapes of the deployment', () => {
  const place = (member) => `the ${member} of submission.md`;
  assert.deepEqual(submission.secretFindings({ title: 'Add the sum',
    text: `Key sk-ant-${'a'.repeat(30)}.` }, place, bound({})),
  ['Remove a key of the shape anthropic-key from the text of submission.md.']);
  const text = `Key acme_${'0a'.repeat(6)}.`;
  assert.deepEqual(submission.secretFindings({ title: 'Add the sum', text }, place, bound({})),
    []);
  const env = bound({}, keyFile([ACME, LONG]));
  assert.deepEqual(submission.secretFindings({ title: `Add lng_${'q'.repeat(8)}`, text }, place,
    env), [
    `Remove a key from the title of submission.md.\nThe key has the shape ${LONG.name}.`,
    'Remove a key of the shape acme-deploy-key from the text of submission.md.',
  ]);
  assert.deepEqual(submission.secretFindings({ title: '-----BEGIN PRIVATE KEY-----' }, place,
    bound({})),
    ['Remove a private key from the title of submission.md.']);
  // Key shapes that cannot be read are one finding, their fix and its cause.
  assert.deepEqual(submission.secretFindings({ title: 'Add the sum', text },
    place, bound({}, harnessHome({ key_shapes: 'missing.json' }))),
  ['Start the run again with qory, which writes key-shapes.json: the scan for keys cannot ' +
    'run.\nqory.key_shapes in inputs.json is set to "missing.json", which is missing.']);
});

test('freeze: the value of a secret variable that starts with / and a line of a key file stop it', () => {
  const dir = checkout();
  const file = path.join(tmp, `key-${count}.json`);
  fs.writeFileSync(file, '{\n  "private": "k3Yv4lu3Of4F1l3"\n}\n');
  write(dir, 'lib/a.js', 'exports.k = "/wJalrXUtnFEMIK7MDENG";\n');
  write(dir, 'lib/b.json', '{\n  "private": "k3Yv4lu3Of4F1l3"\n}\n');
  const got = call(dir, ['freeze', 'deliverable:d-1'], { env: { AWS_SECRET_ACCESS_KEY: '/wJalrXUtnFEMIK7MDENG', SERVICE_KEY_FILE: file } });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), [
    'Remove the value of a secret variable from "lib/a.js", line 1, then freeze again.',
    'Remove the value of a secret variable from "lib/b.json", line 2, then freeze again.',
  ]);
  assert.ok(!got.out.includes('k3Yv4lu3Of4F1l3') && !got.out.includes('wJalrXUtnFEMIK7MDENG'));
});

// ---- diff --------------------------------------------------------------------------------

test('diff: the change from --from to the frozen HEAD, new files included and .qory left out', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'lib/new.js', 'exports.x = 1;\n');
  const dirty = call(dir, ['diff', '--from', start]);
  assert.equal(dirty.status, 1);
  assert.deepEqual(dirty.lines.slice(0, 2), ['Freeze the step first, then run diff again.',
    '  The checkout has 1 changed path, such as "lib/new.js".']);
  // A broken inputs.json stops diff before it shows a path, with the fix and the cause.
  const broken = call(dir, ['diff', '--from', start],
    { plugin: pluginIn(harnessHome({}, { 'inputs.json': '{' })) });
  assert.equal(broken.status, 3, broken.out);
  assert.deepEqual(broken.lines.slice(0, 2), ['Start the run again with qory, which writes ' +
    'inputs.json: the run\'s lists cannot be read.',
  '  $QORY_HARNESS_HOME/inputs.json is no JSON.']);
  assert.equal(call(dir, ['freeze', 'deliverable:d-1']).status, 0);
  const head = sh(dir, 'rev-parse', 'HEAD');
  const got = call(dir, ['diff', '--from', start]);
  assert.equal(got.status, 0, got.out);
  const file = path.join(dir, '.qory/artifacts/.reports/diff', `${start.slice(0, 12)}..${head.slice(0, 12)}.diff`);
  assert.deepEqual(got.lines, [`The change from ${start.slice(0, 12)} to ${head.slice(0, 12)}: 1 file changed, 1 insertion(+).`,
    `Read ${path.relative(dir, file)}.`]);
  assert.match(fs.readFileSync(file, 'utf8'), /^diff --git a\/lib\/new\.js b\/lib\/new\.js\nnew file mode/);
  for (const argv of [['diff'], ['diff', '--from'], ['diff', '--from', 'HEAD~1'],
    ['diff', '--from', start.slice(0, 7)]]) {
    assert.equal(call(dir, argv).status, 2, argv.join(' '));
  }
  assert.equal(call(dir, ['diff', '--from', 'abcdef1'.repeat(6).slice(0, 40)]).status, 3);
});

test('diff --uncommitted: the change from --from to the checkout as it is, index untouched', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'lib/new.js', 'exports.x = 1;\n');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const before = sh(dir, 'status', '--porcelain', '--untracked-files=all');
  const got = call(dir, ['diff', '--from', start, '--uncommitted']);
  assert.equal(got.status, 0, got.out);
  const file = path.join(dir, '.qory/artifacts/.reports/diff',
    `${start.slice(0, 12)}..uncommitted.diff`);
  assert.deepEqual(got.lines, [`The change from ${start.slice(0, 12)} to the working folder: ` +
    '2 files changed, 2 insertions(+), 1 deletion(-).', `Read ${path.relative(dir, file)}.`]);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /^diff --git a\/lib\/new\.js b\/lib\/new\.js\nnew file mode/m);
  assert.match(text, /^-exports\.add = \(a, b\) => a \+ b;\n\+exports\.add = \(a, b\) => b \+ a;$/m);
  // The index of the checkout and its changes stay as they were.
  assert.equal(sh(dir, 'status', '--porcelain', '--untracked-files=all'), before);
  for (const argv of [['diff', '--from', start, '--staged'],
    ['diff', '--from', start, '--uncommitted', '--folder', 'web']]) {
    assert.equal(call(dir, argv).status, 2, argv.join(' '));
  }
});

// ---- revert-attempt ----------------------------------------------------------------------

// attempted makes a checkout whose later commit changes, adds and deletes files, and returns its
// folder, the commit that the attempt started from, and the head after the attempt.
function attempted() {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  write(dir, 'lib/new.js', 'exports.x = 1;\n');
  fs.rmSync(path.join(dir, 'tests/a.test.js'));
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'attempt');
  return { dir, start, head: sh(dir, 'rev-parse', 'HEAD') };
}

test('revert-attempt: one commit with the tree of --base on top of HEAD, nothing left uncommitted', () => {
  const { dir, start, head } = attempted();
  const got = call(dir, ['revert-attempt', '--base', start]);
  assert.equal(got.status, 0, got.out + got.err);
  const made = sh(dir, 'rev-parse', 'HEAD');
  assert.deepEqual(got.lines, [`Reverted to the tree of ${start.slice(0, 12)} in commit ${made}.`]);
  assert.notEqual(made, head);
  assert.equal(sh(dir, 'rev-parse', 'HEAD^'), head);
  assert.equal(sh(dir, 'rev-parse', 'HEAD^{tree}'), sh(dir, 'rev-parse', `${start}^{tree}`));
  assert.equal(sh(dir, 'rev-list', '--count', `${head}..HEAD`), '1');
  assert.equal(sh(dir, 'log', '-1', '--format=%an <%ae>|%cn <%ce>'),
    'qory <qory@localhost>|qory <qory@localhost>');
  assert.equal(sh(dir, 'log', '-1', '--format=%s'), `Revert the attempt to commit ${start.slice(0, 12)}`);
  assert.equal(sh(dir, 'log', '-1', '--format=%b'), `The tree is the tree of this commit:\n${start}`);
  assert.equal(sh(dir, 'status', '--porcelain'), '');
  assert.equal(fs.existsSync(path.join(dir, 'lib/new.js')), false);
  assert.equal(fs.readFileSync(path.join(dir, 'src/a.js'), 'utf8'), 'exports.add = (a, b) => a + b;\n');
  assert.equal(fs.existsSync(path.join(dir, 'tests/a.test.js')), true);
  // An ignored file stays: .qory is no part of a commit.
  assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/index.json')), true);
});

test('revert-attempt: a change that is not committed stops it, and HEAD stays', () => {
  const { dir, start, head } = attempted();
  for (const change of [() => write(dir, 'src/a.js', 'changed\n'),
    () => write(dir, 'lib/untracked.js', 'x\n')]) {
    change();
    const got = call(dir, ['revert-attempt', '--base', start]);
    assert.equal(got.status, 3, got.out + got.err);
    assert.equal(got.lines[0], 'Commit or undo each change, then run revert-attempt again.');
    assert.match(got.lines[1], /^ {2}The checkout has 1 changed path, such as "(src\/a|lib\/untracked)\.js"\.$/);
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
    sh(dir, 'checkout', '-q', '--', 'src/a.js');
    fs.rmSync(path.join(dir, 'lib/untracked.js'), { force: true });
  }
  assert.equal(call(dir, ['revert-attempt', '--base', start]).status, 0);
});

test('revert-attempt: a pattern in .git/info/exclude stops it, and HEAD stays', () => {
  const { dir, start, head } = attempted();
  fs.appendFileSync(path.resolve(dir, sh(dir, 'rev-parse', '--git-path', 'info/exclude')),
    'tests/setup.js\n');
  const got = call(dir, ['revert-attempt', '--base', start]);
  assert.equal(got.status, 3, got.out + got.err);
  assert.deepEqual(got.lines.slice(0, 2), [EXCLUDED, '  "tests/setup.js"']);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
});

test('revert-attempt: a --base that is no commit of the checkout exits 3, a short id or none exits 2', () => {
  const { dir, start, head } = attempted();
  const tree = sh(dir, 'rev-parse', `${start}^{tree}`);
  for (const base of ['abcdef1'.repeat(6).slice(0, 40), tree, sh(dir, 'rev-parse', 'HEAD:src/a.js')]) {
    const got = call(dir, ['revert-attempt', '--base', base]);
    assert.equal(got.status, 3, got.out + got.err);
    assert.equal(got.lines[0], 'Give --base a commit of this checkout, then run revert-attempt again.');
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  }
  for (const argv of [['revert-attempt'], ['revert-attempt', '--base'],
    ['revert-attempt', '--base', start.slice(0, 7)], ['revert-attempt', '--base', 'HEAD'],
    ['revert-attempt', start], ['revert-attempt', '--base', start, 'x']]) {
    assert.equal(call(dir, argv).status, 2, argv.join(' '));
  }
});

test('revert-attempt: a HEAD with the tree of --base already exits 0 and makes no commit', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  for (const empty of [false, true]) {
    if (empty) {
      sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q',
        '--allow-empty', '-m', 'same tree');
    }
    const head = sh(dir, 'rev-parse', 'HEAD');
    const got = call(dir, ['revert-attempt', '--base', start]);
    assert.equal(got.status, 0, got.out + got.err);
    assert.deepEqual(got.lines,
      [`Nothing to revert: HEAD has the tree of ${start.slice(0, 12)} already.`]);
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  }
});

test('revert-attempt: a HEAD with the tree of --base and a change in the checkout still exits 3', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', 'changed\n');
  const got = call(dir, ['revert-attempt', '--base', start]);
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[0], 'Commit or undo each change, then run revert-attempt again.');
});

test('revert-attempt: the mode of a file and a symlink come back, and an ignored file stays', () => {
  const dir = checkout();
  write(dir, 'bin/run.sh', '#!/bin/sh\n');
  fs.chmodSync(path.join(dir, 'bin/run.sh'), 0o755);
  fs.symlinkSync('src/a.js', path.join(dir, 'link'));
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'more');
  const start = sh(dir, 'rev-parse', 'HEAD');
  fs.chmodSync(path.join(dir, 'bin/run.sh'), 0o644);
  fs.rmSync(path.join(dir, 'link'));
  write(dir, 'link', 'a file now\n');
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'attempt');
  write(dir, '.qory/kept.txt', 'data\n');
  const got = call(dir, ['revert-attempt', '--base', start]);
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(fs.statSync(path.join(dir, 'bin/run.sh')).mode & 0o111, 0o111);
  assert.equal(fs.readlinkSync(path.join(dir, 'link')), 'src/a.js');
  assert.equal(fs.readFileSync(path.join(dir, '.qory/kept.txt'), 'utf8'), 'data\n');
  assert.equal(sh(dir, 'status', '--porcelain'), '');
});

// ignoredBase makes a checkout whose first commit tracks the force-added file that is, and whose
// second commit removes it, and returns the folder, the first commit and the second.
function ignoredBase(is, ignore) {
  const dir = checkout();
  write(dir, '.gitignore', `.qory/\n${ignore}\n`);
  write(dir, is, 'tracked\n');
  sh(dir, 'add', '-f', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'base');
  const start = sh(dir, 'rev-parse', 'HEAD');
  sh(dir, 'rm', '-q', is);
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'attempt');
  return { dir, start, head: sh(dir, 'rev-parse', 'HEAD') };
}

// stopped checks that revert-attempt stops for the ignored path put, when the base has the path
// `is` and HEAD lacks it, and returns the checkout and the base.
function stopped(is, ignore, put, make = (dir) => write(dir, put, 'mine\n')) {
  const { dir, start, head } = ignoredBase(is, ignore);
  make(dir);
  assert.equal(sh(dir, 'status', '--porcelain'), '', put);
  const got = call(dir, ['revert-attempt', '--base', start]);
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[0], 'Take each untracked or ignored file that the base has out of the checkout, then run again.');
  assert.equal(got.lines[1], `  The revert would overwrite 1 untracked or ignored path, such as "${is}".`);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  return { dir, start };
}

test('revert-attempt: an ignored file where the base has a file that HEAD lacks stops it, and the file stays', () => {
  // The cases: the same path, a file where the base has a folder, a folder with a file where the
  // base has a file.
  for (const [is, ignore, put] of [['ign', 'ign', 'ign'], ['dir/x', 'dir', 'dir'],
    ['out', 'out', 'out/keep'], ['out', 'out', 'out/a/keep']]) {
    const { dir, start } = stopped(is, ignore, put);
    assert.equal(fs.readFileSync(path.join(dir, put), 'utf8'), 'mine\n');
    fs.rmSync(path.join(dir, put.split('/')[0]), { recursive: true, force: true });
    assert.equal(call(dir, ['revert-attempt', '--base', start]).status, 0, put);
  }
});

// foldsNames reports whether the file system of the tests treats the names a and b as one file.
function foldsNames(a, b) {
  const probe = fs.mkdtempSync(path.join(tmp, 'fold-'));
  fs.writeFileSync(path.join(probe, a), '');
  return fs.existsSync(path.join(probe, b));
}
const NO_FOLD = 'this file system keeps the two names as two files, so reset writes through neither';

test('revert-attempt: names that differ only in case are one path where the file system folds case', {
  skip: foldsNames('caseprobe', 'CASEPROBE') ? false : NO_FOLD,
}, () => {
  for (const [is, ignore, put] of [['Ign5', 'ign5', 'ign5'], ['IgnD/f', 'ignD', 'ignD/f'],
    ['Ign6', 'ign6', 'ign6/f'], ['Ign7/k', 'ign7', 'ign7']]) {
    const { dir } = stopped(is, ignore, put);
    assert.equal(fs.readFileSync(path.join(dir, put), 'utf8'), 'mine\n');
  }
});

test('revert-attempt: a setting core.ignorecase of false changes nothing on such a file system', {
  skip: foldsNames('caseprobe', 'CASEPROBE') ? false : NO_FOLD,
}, () => {
  for (const [is, ignore, put] of [['Ign5', 'ign5', 'ign5'], ['Ign7/k', 'ign7', 'ign7']]) {
    const { dir } = stopped(is, ignore, put, (made) => {
      sh(made, 'config', 'core.ignorecase', 'false');
      write(made, put, 'mine\n');
    });
    assert.equal(fs.readFileSync(path.join(dir, put), 'utf8'), 'mine\n');
  }
});

// Names that the file system may fold although toLowerCase keeps them apart: the file on disk has
// the first name, and the base tracks the second.
for (const [on, tracks] of [['n_ſ', 'n_s'], ['n_s', 'n_ſ'], ['n_ς', 'n_σ'],
  ['n_σ', 'n_ς'], ['n_ß', 'n_ss'], ['n_ss', 'n_ß'], ['n_µ', 'n_μ'],
  ['n_μ', 'n_µ']]) {
  test(`revert-attempt: ${JSON.stringify(on)} on disk and ${JSON.stringify(tracks)} in the base are one path where the file system folds them`, {
    skip: foldsNames(on, tracks) ? false : NO_FOLD,
  }, () => {
    const { dir } = stopped(tracks, 'n_*', on);
    assert.equal(fs.readFileSync(path.join(dir, on), 'utf8'), 'mine\n');
  });
}

test('revert-attempt: a folder with tracked files only and a tracked file in the way do not stop it', () => {
  // The base has the file box, where HEAD has the tracked file box/a.txt, and the file leaf/k,
  // where HEAD has the tracked file leaf.
  const dir = checkout();
  write(dir, 'box', 'file\n');
  write(dir, 'leaf/k', 'k\n');
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'base');
  const start = sh(dir, 'rev-parse', 'HEAD');
  sh(dir, 'rm', '-q', 'box', 'leaf/k');
  write(dir, 'box/a.txt', 'a\n');
  write(dir, 'leaf', 'now a file\n');
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'attempt');
  const got = call(dir, ['revert-attempt', '--base', start]);
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(fs.readFileSync(path.join(dir, 'box'), 'utf8'), 'file\n');
  assert.equal(fs.readFileSync(path.join(dir, 'leaf/k'), 'utf8'), 'k\n');
  assert.equal(sh(dir, 'status', '--porcelain'), '');
});

test('revert-attempt: a tracked file that HEAD has in another case does not stop it', {
  skip: foldsNames('caseprobe', 'CASEPROBE') ? false : NO_FOLD,
}, () => {
  const dir = checkout();
  write(dir, 'foo', 'file\n');
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'base');
  const start = sh(dir, 'rev-parse', 'HEAD');
  sh(dir, 'rm', '-q', 'foo');
  write(dir, 'Foo', 'file\n');
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'attempt');
  const got = call(dir, ['revert-attempt', '--base', start]);
  assert.equal(got.status, 0, got.out + got.err);
  assert.ok(fs.readdirSync(dir).includes('foo'));
  assert.ok(!fs.readdirSync(dir).includes('Foo'));
});

test('revert-attempt: a nested repository at a parent of an added path stops it, and its files stay', () => {
  const { dir, start } = stopped('ign16/f', 'ign16', 'ign16/g', (made) => {
    write(made, 'ign16/g', 'one\n');
    sh(path.join(made, 'ign16'), 'init', '-q');
    sh(path.join(made, 'ign16'), 'add', 'g');
    sh(path.join(made, 'ign16'), '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'x');
    write(made, 'ign16/g', 'mine\n');
  });
  assert.equal(fs.readFileSync(path.join(dir, 'ign16/g'), 'utf8'), 'mine\n');
  fs.rmSync(path.join(dir, 'ign16'), { recursive: true, force: true });
  assert.equal(call(dir, ['revert-attempt', '--base', start]).status, 0);
});

const TAKE = 'Take each untracked or ignored file that the base has out of the checkout, then run again.';
const BAD_NAME = Buffer.from([0x62, 0xff, 0x63]);
// The first line when reset fails after it wrote some files.
const RESET_FAILED = "Run git status, then git reset --hard HEAD if the changes are only the revert's.";

// withBadName returns a checkout that HEAD has, and a commit on it that adds the file with the
// name, BAD_NAME by default, built with git plumbing: that name is no UTF-8, and a file system may
// refuse it.
function withBadName(name = BAD_NAME) {
  const dir = checkout();
  write(dir, '.gitignore', '.qory/\nb*\n');
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'start');
  const index = path.join(tmp, `index-${count}`);
  const env = { ...process.env, GIT_INDEX_FILE: index, GIT_AUTHOR_NAME: 't', GIT_COMMITTER_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_EMAIL: 't@example.com' };
  const plumbing = (input, ...args) => {
    const ran = childProcess.spawnSync('git', ['-C', dir, ...args], { env, input });
    assert.equal(ran.status, 0, `git ${args.join(' ')}: ${ran.stderr}`);
    return ran.stdout.toString().trim();
  };
  plumbing('', 'read-tree', 'HEAD');
  const blob = plumbing('data\n', 'hash-object', '-w', '--stdin');
  plumbing(Buffer.concat([Buffer.from(`100644 ${blob}\t`), name, Buffer.from('\n')]),
    'update-index', '--index-info');
  const tree = plumbing('', 'write-tree');
  return { dir, base: plumbing('', 'commit-tree', tree, '-p', 'HEAD', '-m', 'adds a file') };
}

// holdsBadName reports whether the file system of the tests holds a file with the name BAD_NAME.
// It tries in a new folder, so that it never removes a file of a checkout.
function holdsBadName() {
  const probe = fs.mkdtempSync(path.join(tmp, 'name-'));
  try {
    fs.writeFileSync(Buffer.concat([Buffer.from(`${probe}/`), BAD_NAME]), 'x');
    return true;
  } catch {
    return false;
  }
}

test('revert-attempt: a base that adds a name that is not UTF-8 does not stop the revert when the checkout lacks that name', () => {
  const { dir, base } = withBadName();
  const got = call(dir, ['revert-attempt', '--base', base]);
  assert.notEqual(got.lines[0], TAKE);
  if (holdsBadName()) {
    assert.equal(got.status, 0, got.out + got.err);
    assert.equal(fs.readFileSync(Buffer.concat([Buffer.from(`${dir}/`), BAD_NAME]), 'utf8'), 'data\n');
  }
});

test('revert-attempt: a name that is not UTF-8 that the checkout has stops it', (t) => {
  const { dir, base } = withBadName();
  if (!holdsBadName()) {
    t.skip('this file system holds no name that is not UTF-8');
    return;
  }
  fs.writeFileSync(Buffer.concat([Buffer.from(`${dir}/`), BAD_NAME]), 'mine\n');
  const got = call(dir, ['revert-attempt', '--base', base]);
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[0], TAKE);
});

test('revert-attempt: a name over the limit of the file system exits 3 with git\'s error, and HEAD stays', () => {
  // No file with such a name can exist, so the guard finds nothing in the way; reset then fails.
  const { dir, base } = withBadName(Buffer.from('b'.repeat(300)));
  const head = sh(dir, 'rev-parse', 'HEAD');
  const got = call(dir, ['revert-attempt', '--base', base]);
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[0], RESET_FAILED);
  assert.match(got.lines[1], /^ {2}git reset failed: /);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
});

test('revert-attempt: a folder nested deeper than a path may be stops it, with no stack trace', () => {
  // Under src/b, which the base adds as a file, the checkout has 25 folders of 200 characters
  // each, more than any path may hold, so the lookup of the deepest one fails on its name.
  const name = 'n'.repeat(200);
  const levels = 25;
  const home = process.cwd();
  const { dir } = stopped('src/b', 'src/b', 'src/b/deep', (made) => {
    try {
      process.chdir(path.join(made, 'src'));
      fs.mkdirSync('b');
      process.chdir('b');
      for (let at = 0; at < levels; at += 1) {
        fs.mkdirSync(name);
        process.chdir(name);
      }
      fs.writeFileSync('keep', 'mine\n');
    } finally {
      process.chdir(home);
    }
  });
  // The tree is removed one level at a time, as no call takes its whole path.
  try {
    process.chdir(path.join(dir, 'src/b'));
    for (let at = 0; at < levels; at += 1) process.chdir(name);
    fs.unlinkSync('keep');
    for (let at = 0; at < levels; at += 1) {
      process.chdir('..');
      fs.rmdirSync(name);
    }
  } finally {
    process.chdir(home);
  }
});

test('revert-attempt: a rebase in progress stops it, and HEAD stays', () => {
  const { dir, start, head } = attempted();
  for (const state of ['rebase-merge', 'rebase-apply']) {
    const folder = path.resolve(dir, sh(dir, 'rev-parse', '--git-path', state));
    fs.mkdirSync(folder);
    const got = call(dir, ['revert-attempt', '--base', start]);
    assert.equal(got.status, 3, got.out + got.err);
    assert.equal(got.lines[0], 'End the rebase with git rebase --continue or --abort, then run again.');
    assert.equal(got.lines[1], `  The git folder has ${state}, so the rebase is not done.`);
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
    fs.rmdirSync(folder);
  }
  assert.equal(call(dir, ['revert-attempt', '--base', start]).status, 0);
});

// resetShim returns the PATH with a program git in front. It writes the arguments of reset to the
// file of SHIM_LOG, prints the text of SHIM_FAIL on stderr and exits 128 when that is set, and is
// the real git otherwise.
function resetShim() {
  const real = childProcess.spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
  const bin = path.join(tmp, `shim-${count}`);
  write(bin, 'git', `#!/bin/sh
for each in "$@"; do
  if [ "$each" = reset ]; then
    printf '%s\\n' "$@" > "$SHIM_LOG"
    if [ -n "$SHIM_FAIL" ]; then printf '%b' "$SHIM_FAIL" >&2; exit 128; fi
  fi
done
exec ${real} "$@"
`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  return `${bin}:${process.env.PATH}`;
}

test('revert-attempt: the line of a failed reset is the first line of git that is no hint', () => {
  const { dir, start, head } = attempted();
  const SHIM_FAIL = "hint: Support for <GIT_DIR>/info/grafts is deprecated\n" +
    "error: Entry 'src/a.js' not uptodate. Cannot merge.\nfatal: Could not reset index file.\n";
  const got = call(dir, ['revert-attempt', '--base', start], { env: { PATH: resetShim(),
    SHIM_LOG: path.join(tmp, 'unused-log'), SHIM_FAIL } });
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[0], RESET_FAILED);
  assert.equal(got.lines[1], "  git reset failed: error: Entry 'src/a.js' not uptodate. Cannot merge.");
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
});

test('revert-attempt: the line of a failed reset skips a blank line of git', () => {
  const { dir, start } = attempted();
  const got = call(dir, ['revert-attempt', '--base', start], { env: { PATH: resetShim(),
    SHIM_LOG: path.join(tmp, 'unused-log'), SHIM_FAIL: "\n  \nerror: Entry 'src/a.js' not uptodate.\n" } });
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[1], "  git reset failed: error: Entry 'src/a.js' not uptodate.");
});

test('revert-attempt: reset does not recurse into submodules', () => {
  const { dir, start } = attempted();
  const log = path.join(tmp, `reset-log-${count}`);
  const got = call(dir, ['revert-attempt', '--base', start], { env: { PATH: resetShim(), SHIM_LOG: log } });
  assert.equal(got.status, 0, got.out + got.err);
  assert.ok(fs.readFileSync(log, 'utf8').includes('-c\nsubmodule.recurse=false\nreset\n'));
});

test('revert-attempt: a tracked file under .qory that HEAD and the base share, with a change, stops it', () => {
  for (const assumed of [false, true]) {
    const dir = checkout();
    const commit = (message) => sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com',
      'commit', '-q', '-m', message);
    write(dir, '.qory/x', 'one\n');
    sh(dir, 'add', '-f', '.qory/x');
    commit('base');
    const start = sh(dir, 'rev-parse', 'HEAD');
    write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
    sh(dir, 'add', '-A');
    commit('attempt');
    const head = sh(dir, 'rev-parse', 'HEAD');
    if (assumed) sh(dir, 'update-index', '--assume-unchanged', '.qory/x');
    write(dir, '.qory/x', 'mine\n');
    const got = call(dir, ['revert-attempt', '--base', start]);
    assert.equal(got.status, 3, `${assumed} ${got.out}${got.err}`);
    assert.equal(got.lines[0], 'Commit or undo each change, then run revert-attempt again.');
    assert.equal(got.lines[1], '  The checkout has 1 changed path, such as ".qory/x".');
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
    assert.equal(fs.readFileSync(path.join(dir, '.qory/x'), 'utf8'), 'mine\n');
  }
});

test('revert-attempt: an untracked file under .qory is no change', () => {
  const dir = checkout();
  write(dir, '.gitignore', 'unrelated\n');
  sh(dir, 'add', '.gitignore');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'start');
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  sh(dir, 'add', 'src');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'attempt');
  assert.match(sh(dir, 'status', '--porcelain'), /\.qory\//);
  assert.equal(call(dir, ['revert-attempt', '--base', start]).status, 0);
});

// gitlink commits, on the checkout, the path sm as a submodule entry, as git writes it, with the
// commit of the checkout as its id.
function gitlink(dir) {
  sh(dir, 'update-index', '--add', '--cacheinfo', `160000,${sh(dir, 'rev-parse', 'HEAD')},sm`);
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'submodule');
}

test('revert-attempt: a path that is a submodule in HEAD or in the base stops it, whichever way', () => {
  // The base has the file sm, HEAD has the submodule sm, and its folder holds a file that git
  // does not list.
  const into = checkout();
  write(into, 'sm', 'file\n');
  sh(into, 'add', '-A');
  sh(into, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'base');
  const start = sh(into, 'rev-parse', 'HEAD');
  sh(into, 'rm', '-q', 'sm');
  gitlink(into);
  write(into, 'sm/secret.env', 'mine\n');
  // The base lacks sm, HEAD has the submodule sm.
  const out = checkout();
  const before = sh(out, 'rev-parse', 'HEAD');
  gitlink(out);
  fs.mkdirSync(path.join(out, 'sm'));
  // The base has the submodule sm, HEAD lacks it.
  const gone = checkout();
  gitlink(gone);
  const kept = sh(gone, 'rev-parse', 'HEAD');
  sh(gone, 'update-index', '--force-remove', 'sm');
  sh(gone, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'drop');
  for (const [dir, base] of [[into, start], [out, before], [gone, kept]]) {
    const head = sh(dir, 'rev-parse', 'HEAD');
    const got = call(dir, ['revert-attempt', '--base', base]);
    assert.equal(got.status, 3, got.out + got.err);
    assert.equal(got.lines[0], 'Report to a member: the revert cannot cross a submodule.');
    assert.equal(got.lines[1], '  "sm" is a submodule in HEAD or in the base.');
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  }
  assert.equal(fs.readFileSync(path.join(into, 'sm/secret.env'), 'utf8'), 'mine\n');
});

test('revert-attempt: a tracked file under .qory with a change in the checkout stops it', () => {
  const dir = checkout();
  const commit = (message) => sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com',
    'commit', '-q', '-m', message);
  write(dir, '.qory/x', '1\n');
  sh(dir, 'add', '-f', '.qory/x');
  commit('base');
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, '.qory/x', '2\n');
  sh(dir, 'add', '-f', '.qory/x');
  commit('attempt');
  const head = sh(dir, 'rev-parse', 'HEAD');
  write(dir, '.qory/x', 'mine\n');
  const got = call(dir, ['revert-attempt', '--base', start]);
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[0], 'Commit or undo each change, then run revert-attempt again.');
  assert.equal(got.lines[1], '  The checkout has 1 changed path, such as ".qory/x".');
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  assert.equal(fs.readFileSync(path.join(dir, '.qory/x'), 'utf8'), 'mine\n');
  write(dir, '.qory/x', '2\n');
  assert.equal(call(dir, ['revert-attempt', '--base', start]).status, 0);
  assert.equal(fs.readFileSync(path.join(dir, '.qory/x'), 'utf8'), '1\n');
});

// A folder that no one may read or search stops it: nothing can list what is in it. root reads
// any folder.
const ROOT = typeof process.getuid === 'function' && process.getuid() === 0;
for (const [name, is, put] of [['read', 'out', 'out/keep'], ['search', 'd/f', 'd/x']]) {
  test(`revert-attempt: a folder that no one may ${name} stops it`, { skip: ROOT && 'root may read each folder' }, () => {
    const { dir, start, head } = ignoredBase(is, is.split('/')[0]);
    write(dir, put, 'mine\n');
    const folder = path.join(dir, put.split('/')[0]);
    fs.chmodSync(folder, 0);
    try {
      const got = call(dir, ['revert-attempt', '--base', start]);
      assert.equal(got.status, 3, got.out + got.err);
      assert.equal(got.lines[0], TAKE);
      assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
    } finally {
      fs.chmodSync(folder, 0o755);
    }
  });
}

test('revert-attempt: an ignored file that is a hard link to a tracked file that the base lacks does not stop it', () => {
  const dir = checkout();
  write(dir, '.gitignore', '.qory/\np\n');
  write(dir, 'p', 'x\n');
  sh(dir, 'add', '-f', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'base');
  const start = sh(dir, 'rev-parse', 'HEAD');
  sh(dir, 'rm', '-q', 'p');
  write(dir, 'h', 'x\n');
  sh(dir, 'add', 'h');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'attempt');
  fs.linkSync(path.join(dir, 'h'), path.join(dir, 'p'));
  const got = call(dir, ['revert-attempt', '--base', start]);
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(fs.existsSync(path.join(dir, 'h')), false);
  assert.equal(fs.readFileSync(path.join(dir, 'p'), 'utf8'), 'x\n');
});

test('revert-attempt: a HEAD with no commit exits 3', () => {
  const { dir, start } = attempted();
  sh(dir, 'checkout', '-q', '--orphan', 'empty');
  sh(dir, 'rm', '-rfq', '.');
  const got = call(dir, ['revert-attempt', '--base', start]);
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[0], 'Commit once on this branch, then run revert-attempt again.');
});

// ---- run locked --------------------------------------------------------------------------

const sha256 = (file) => require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// planSha returns the SHA-256 of build-plan version number in the artifact folder of dir, or
// 64 times 0 when the folder lacks it.
const planSha = (dir, number) => {
  const file = path.join(dir, `.qory/artifacts/build-plan/main/v${number}/build-plan.md`);
  return fs.existsSync(file) ? sha256(file) : '0'.repeat(64);
};

// lockOf writes acceptance-lock versions to the artifact folder of dir and lists them in its
// index.json beside the build plan, as a pull writes them. Each version is { checks,
// cancelled, commit, buildPlan, keep, again }, each check { criterion, path, command,
// repository, format }, with format junit unless it is set, and none when it is null; a
// file gets the SHA-256 of its bytes in dir at the call, or sha
// when set. commit is the lock's commit, else HEAD of dir. buildPlan is the
// build-plan version of the lock, with the SHA-256 of its file in the artifact folder. The
// lock has a step manifest whose put_back.keep is keep, a list of { repository, path }, else
// none, and whose put_back.steps is again, else the id of every check, and whose steps have
// minutes, else 5, and resultFile, else out/junit.xml.
function lockOf(dir, versions) {
  const index = JSON.parse(fs.readFileSync(path.join(dir, '.qory/artifacts/index.json'), 'utf8'));
  const entry = (file, sha, repository) => ({ ...(repository ? { repository } : {}), path: file,
    sha256: sha || sha256(path.join(dir, repository ? `.qory/repositories/${repository}` : '',
      file)) });
  const listed = versions.map((one, at) => {
    const lock = {
      criteria: { version: 1 }, start_commit: 'a'.repeat(40),
      commit: one.commit || sh(dir, 'rev-parse', 'HEAD'),
      checks: one.checks.map((check) => ({ criterion: check.criterion,
        ...entry(check.path, check.sha, check.repository), command: check.command,
        ...(check.format === null ? {} : { format: check.format || 'junit' }), failed_with: 1 })),
      ...(one.buildPlan ? { build_plan: { version: one.buildPlan,
        sha256: planSha(dir, one.buildPlan) } } : {}),
    };
    const seen = {};
    const ids = one.checks.map((check) => {
      seen[check.criterion] = (seen[check.criterion] || 0) + 1;
      return `${check.criterion}-${seen[check.criterion]}`;
    });
    lock.step_manifest = {
      steps: one.checks.map((check, place) => ({ id: ids[place], command: check.command,
        result_file: one.resultFile || 'out/junit.xml', minutes: one.minutes || 5,
        read_only: [] })),
      put_back: { base: [{ commit: lock.commit }], folders: [{ path: '.' }], keep: one.keep || [],
        steps: one.again || ids },
      ...(one.install ? { install: one.install } : {}),
    };
    write(dir, `.qory/artifacts/acceptance-lock/main/v${at + 1}/acceptance-lock.json`,
      JSON.stringify(lock));
    return { id: `lock_${at + 1}`, number: at + 1, writer: { kind: 'run', run_id: 'run_1' },
      files: [],
      ...(one.cancelled ? { cancelled: true } : {}) };
  });
  index.artifacts.push({ type: 'acceptance-lock', name: 'main', approved_version: null,
    newest_version: Math.max(0, ...listed.filter((one) => !one.cancelled)
      .map((one) => one.number)) || null, versions: listed.reverse() });
  write(dir, '.qory/artifacts/index.json', JSON.stringify(index));
}

// stepOf returns the lock of file with the members of fields set in the first step of its
// step manifest, and a member of fields that is undefined left out.
function stepOf(file, fields) {
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
  Object.assign(lock.step_manifest.steps[0], fields);
  return lock;
}

// lockedCheckout returns a checkout with the checks of ac-1 and ac-2 committed and locked, and
// a helper, tests/helper.js, committed beside them, with more as more fields of the lock
// version, and plan as the build plan of checkout.
function lockedCheckout(more = {}, plan = PLAN()) {
  const dir = checkout(plan);
  write(dir, 'tests/ac1.test.js', "if (require('../src/a.js').add(2, 2) !== 4) throw new Error('ac-1');\n");
  write(dir, 'tests/ac2.test.js', "if (require('../src/a.js').add(0, 1) !== 1) throw new Error('ac-2');\n");
  write(dir, 'tests/helper.js', 'module.exports = 1;\n');
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'checks');
  lockOf(dir, [{ checks: [
    { criterion: 'ac-1', path: 'tests/ac1.test.js', command: 'node tool/runner.js tests/ac1.test.js' },
    { criterion: 'ac-2', path: 'tests/ac2.test.js', command: 'node tool/runner.js tests/ac2.test.js' },
  ], ...more }]);
  return dir;
}

// fetchHome returns { plugin, inputs, env, fetched } of the home of a run, whose inputs.json,
// at inputs, has the members of data and, when data has none, qory.fetch: a command that adds
// the folder it runs in to the file fetched. env has a new HOME, where the marker of the fetch
// goes.
function fetchHome(data = { qory: {} }) {
  const home = fs.mkdtempSync(path.join(tmp, 'fetch-home-'));
  const plugin = composed.compose(home);
  const inputs = path.join(home, 'inputs.json');
  const fetched = path.join(home, 'fetched.txt');
  const code = `require('fs').appendFileSync(${JSON.stringify(fetched)}, process.cwd() + '\\n')`;
  composed.writeInputs(inputs, { ...data, qory: { run_id: 'run_1', harness_extensions: {},
    start_commits: [], start_artifacts: '',
    fetch: [`${process.execPath} -e ${JSON.stringify(code)}`], ...data.qory } });
  return { plugin, inputs, env: { HOME: fs.mkdtempSync(path.join(tmp, 'home-')) }, fetched };
}

test('run locked: runs each check of the lock once and records each, green when all pass', () => {
  const dir = lockedCheckout();
  const got = call(dir, ['run', 'locked']);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /^Ran 2 locked checks of acceptance-lock version 1 on [0-9a-f]{12}: 2 green, 0 red\.$/);
  const record = lastRecord(dir);
  assert.deepEqual([record.kind, record.state, record.lock, record.limit_minutes, record.checks.length],
    ['locked', 'green', 1, 5, 2]);
  assert.deepEqual(record.checks.map((one) => [one.criterion, one.state, one.counts.tests]),
    [['ac-1', 'green', 1], ['ac-2', 'green', 1]]);
  const one = call(dir, ['run', 'locked', 'ac-2']);
  assert.equal(one.status, 0, one.out);
  assert.deepEqual(lastRecord(dir).checks.map((check) => check.criterion), ['ac-2']);
  assert.equal(call(dir, ['run', 'locked', 'ac-9']).status, 3);
  assert.equal(call(dir, ['run', 'locked', '../x']).status, 2);
  // With qory.fetch in the home of a Build run, the first run fetches once, in the checkout.
  const fetching = lockedCheckout();
  const build = verifyRun(fetching, { steps: false });
  const data = JSON.parse(fs.readFileSync(path.join(build.home, 'inputs.json'), 'utf8'));
  const home = fetchHome(data);
  const env = { ...build.env, ...home.env, QORY_HARNESS_HOME: path.dirname(home.inputs) };
  for (let at = 0; at < 2; at += 1) {
    const ran = call(fetching, ['run', 'locked'], { env });
    assert.equal(ran.status, 0, ran.out);
  }
  assert.equal(fs.readFileSync(home.fetched, 'utf8'), `${fs.realpathSync(fetching)}\n`);
  assert.deepEqual(records(fetching).filter((one) => one.verb === 'fetch')
    .map((one) => [one.before, one.state]), [['run locked', 'green']]);
});

test('run locked: refuses a commit that tracks a file in .reports/', () => {
  const dir = lockedCheckout();
  const own = call(dir, ['run', 'locked']);
  assert.equal(own.status, 0, own.out);
  // Outside a run the record has no run id, so matrix, which needs a run, never reads it.
  assert.equal(lastRecord(dir).run_id, null);
  write(dir, '.reports/runs/9999-12-31T00-00-00-1-aaaaaa.json', '{}');
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'plant');
  const refused = call(dir, ['run', 'locked']);
  assert.equal(refused.status, 3, refused.out);
  assert.equal(refused.lines[0],
    'Remove .reports/runs/9999-12-31T00-00-00-1-aaaaaa.json from the commit, then run locked ' +
      'again.');
  assert.equal(refused.lines[1],
    '  Git tracks 1 file in .reports/ of the checkout: ' +
      '.reports/runs/9999-12-31T00-00-00-1-aaaaaa.json.');
});

test('run locked: takes a criterion up to ac-9999, and no ac-0, ac-01 or ac-10000', () => {
  const dir = checkout();
  write(dir, 'tests/ac123.test.js',
    "if (require('../src/a.js').add(2, 2) !== 4) throw new Error('ac-123');\n");
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'check');
  lockOf(dir, [{ checks: [{ criterion: 'ac-123', path: 'tests/ac123.test.js',
    command: 'node tool/runner.js tests/ac123.test.js' }] }]);
  const got = call(dir, ['run', 'locked', 'ac-123']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.criterion, one.state]),
    [['ac-123', 'green']]);
  // ac-9999 has the form of a criterion, and the lock has no check of it.
  const unknown = call(dir, ['run', 'locked', 'ac-9999']);
  assert.equal(unknown.status, 3, unknown.out + unknown.err);
  assert.match(unknown.out + unknown.err, /Give run locked a criterion that /);
  for (const bad of ['ac-0', 'ac-01', 'ac-10000']) {
    const refused = call(dir, ['run', 'locked', bad]);
    const text = refused.out + refused.err;
    assert.equal(refused.status, 2, `${bad}: ${text}`);
    assert.match(text, /Give run locked criteria such as ac-1, or none\./, bad);
    assert.ok(text.includes(`"${bad}" is not one.`), `${bad}: ${text}`);
  }
});

test('run locked: a withdrawn lock runs no check, also after a write to a locked file', () => {
  const dir = lockedCheckout();
  // Version 2 withdraws the lock, and an agent then weakens a locked check.
  const index = JSON.parse(fs.readFileSync(path.join(dir, '.qory/artifacts/index.json'), 'utf8'));
  const lock = index.artifacts.find((one) => one.type === 'acceptance-lock');
  lock.versions.unshift({ id: 'lock_2', number: 2, writer: { kind: 'run', run_id: 'run_1' },
    files: [], withdrawn: true });
  lock.newest_version = 2;
  write(dir, '.qory/artifacts/index.json', JSON.stringify(index));
  for (const text of [null, 'process.exitCode = 0;\n']) {
    if (text) write(dir, 'tests/ac1.test.js', text);
    const got = call(dir, ['run', 'locked']);
    assert.equal(got.status, 3, got.out);
    assert.equal(got.lines[0], 'Report to a member: acceptance-lock was withdrawn, so the ' +
      'locked checks cannot be verified.');
  }
});

test('run locked: a locked file that differs from the lock is red, and no check runs', () => {
  const dir = lockedCheckout();
  write(dir, 'tests/ac1.test.js', '\n');
  const got = call(dir, ['run', 'locked']);
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Restore "tests/ac1.test.js".', '  The bytes of "tests/ac1.test.js" differ from acceptance-lock version 1.']);
  assert.match(got.lines.at(-1), /^Ran no locked check on [0-9a-f]{12} with uncommitted changes: 1 finding on the files of acceptance-lock version 1\.$/);
  assert.equal(lastRecord(dir).checks, undefined);
  sh(dir, 'checkout', '-q', 'tests/ac1.test.js');
  // A helper is no locked file: a change to it is for Build's test review.
  write(dir, 'tests/helper.js', 'module.exports = 2;\n');
  const helper = call(dir, ['run', 'locked', 'ac-2']);
  assert.equal(helper.status, 0, helper.out);
});

test('run locked: a failed test, zero tests, a skip, no result file, a missing tool and a timeout are red', () => {
  const dir = lockedCheckout();
  write(dir, 'src/a.js', 'exports.add = (a, b) => a - b;\n');
  const failed = call(dir, ['run', 'locked']);
  assert.equal(failed.status, 0, failed.out);
  assert.deepEqual(failed.lines.slice(0, 4), ['Fix the code until the locked check of ac-1 passes.',
    '  1 of 1 tests failed.', 'Fix the code until the locked check of ac-2 passes.',
    '  1 of 1 tests failed.']);
  assert.match(failed.lines.at(-1), /: 0 green, 2 red\.$/);
  assert.deepEqual(lastRecord(dir).checks.map((one) => one.state), ['red', 'red']);
  sh(dir, 'checkout', '-q', 'src/a.js');
  const zero = call(dir, ['run', 'locked', 'ac-1'], { env: { FAKE_MODE: 'zero' } });
  assert.equal(zero.status, 1);
  assert.deepEqual(zero.lines.slice(0, 2), ['Fix the code so that the locked check of ac-1 runs its tests, or report to a member.',
    '  It ran zero tests, and a run with zero tests is red.']);
  const skip = call(dir, ['run', 'locked', 'ac-1'], { env: { FAKE_MODE: 'skip' } });
  assert.equal(skip.status, 1);
  assert.equal(skip.lines[0], 'Report to a member: the locked check of ac-1 skips a test, and a skipped test is red.');
  const hook = call(dir, ['run', 'locked', 'ac-1'], { env: { FAKE_MODE: 'hook' } });
  assert.equal(hook.status, 0);
  assert.deepEqual(hook.lines.slice(0, 2), ['Fix the code until the locked check of ac-1 passes.',
    '  2 of its tests did not run after a failure in tests/a.test.js: setup broke.']);
  assert.equal(hook.out.split('Fix the code until the locked check of ac-1 passes.').length, 2,
    hook.out);
  const nowrite = call(dir, ['run', 'locked', 'ac-1'], { env: { FAKE_MODE: 'nowrite' } });
  assert.equal(nowrite.status, 1);
  assert.deepEqual(nowrite.lines.slice(0, 2), ['Report to a member: the locked check of ac-1 wrote no ' +
    'results to the Result file.', '  out/junit.xml is the Result file of targeted in the build plan, so ' +
    'no test counts.']);
  const slow = call(dir, ['run', 'locked', 'ac-1'], { env: { FAKE_MODE: 'sleep' }, minuteMs: 300 });
  assert.equal(slow.status, 1);
  assert.equal(slow.lines[0], 'Make the code faster, or raise command_limits_minutes.targeted_checks in qory.yaml.');
  assert.deepEqual([lastRecord(dir).checks[0].timed_out, lastRecord(dir).limit_minutes], [true, 5]);
  const tool = lockedCheckout();
  fs.rmSync(path.join(tool, '.qory/artifacts/acceptance-lock'), { recursive: true });
  const index = JSON.parse(fs.readFileSync(path.join(tool, '.qory/artifacts/index.json'), 'utf8'));
  index.artifacts = index.artifacts.filter((one) => one.type !== 'acceptance-lock');
  write(tool, '.qory/artifacts/index.json', JSON.stringify(index));
  // The targeted command of the plan names a tool that is not installed.
  write(tool, '.qory/artifacts/build-plan/main/v1/build-plan.md', PLAN({ targeted:
    '| targeted | `no-such-tool-of-the-test` | `**` | `out/junit.xml` | junit | none | repository: `package.json` |' }));
  lockOf(tool, [{ checks: [{ criterion: 'ac-1', path: 'tests/ac1.test.js',
    command: 'no-such-tool-of-the-test tests/ac1.test.js' }] }]);
  const missing = call(tool, ['run', 'locked']);
  assert.equal(missing.status, 1);
  assert.equal(missing.lines[0], 'Install the tool that the locked check of ac-1 needs, then run locked again.');
});

test('run locked: a command other than the targeted command and the path is red', () => {
  const dir = lockedCheckout();
  fs.rmSync(path.join(dir, '.qory/artifacts/acceptance-lock'), { recursive: true });
  const index = JSON.parse(fs.readFileSync(path.join(dir, '.qory/artifacts/index.json'), 'utf8'));
  index.artifacts = index.artifacts.filter((one) => one.type !== 'acceptance-lock');
  write(dir, '.qory/artifacts/index.json', JSON.stringify(index));
  // ac-1 has the built command with more shell text after it; ac-2 has the built command.
  lockOf(dir, [{ checks: [
    { criterion: 'ac-1', path: 'tests/ac1.test.js',
      command: 'node tool/runner.js tests/ac1.test.js; touch planted' },
    { criterion: 'ac-2', path: 'tests/ac2.test.js',
      command: 'node tool/runner.js tests/ac2.test.js' },
  ] }]);
  const got = call(dir, ['run', 'locked']);
  assert.equal(got.status, 1, got.out);
  assert.equal(fs.existsSync(path.join(dir, 'planted')), false);
  assert.deepEqual(got.lines.slice(0, 2), [
    'Lock the check of ac-1 with the command of its targeted row in the build plan.',
    '  The lock has "node tool/runner.js tests/ac1.test.js; touch planted", not ' +
      '"node tool/runner.js tests/ac1.test.js", so the check did not run.']);
  assert.match(got.lines.at(-1), /: 1 green, 1 red\.$/);
  const [first, second] = lastRecord(dir).checks;
  assert.deepEqual([first.state, first.exit, first.reasons[0]], ['red', undefined,
    'Lock the check of ac-1 with the command of its targeted row in the build plan.']);
  assert.deepEqual([second.state, second.counts.tests], ['green', 1]);
  // With no targeted row of the check's path in the plan, no check runs.
  write(dir, '.qory/artifacts/build-plan/main/v1/build-plan.md', PLAN({ targeted:
    '| targeted | none | none | `out/junit.xml` | junit | none | repository: `package.json` |' }));
  const none = call(dir, ['run', 'locked', 'ac-2']);
  assert.equal(none.status, 1, none.out);
  assert.deepEqual(none.lines.slice(0, 2), ['Add a targeted row whose Test files match the ' +
    'check of ac-2 to the build plan, then lock again.', '  No targeted row of build-plan ' +
    'version 1 matches tests/ac2.test.js, so the check did not run.']);
});

test('run locked: each check runs with the command of its row and reads its Result file', () => {
  // Catches: one targeted row for every check, or one Result file for every check, also as
  // a change of the checkout. The plan has a row per test tool, each with a Result file.
  const dir = tools([UNIT, E2E], { '.gitignore': '.qory/\ncalls-*.log\n' });
  lockOf(dir, [{ checks: [
    { criterion: 'ac-1', path: 'tests/a.test.js',
      command: 'node tool/args.js unit tests/a.test.js' },
    { criterion: 'ac-2', path: 'e2e/a.spec.js',
      command: 'node tool/args.js e2e e2e/a.spec.js --trace' },
  ] }]);
  const got = call(dir, ['run', 'locked']);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1),
    /^Ran 2 locked checks of acceptance-lock version 1 on [0-9a-f]{12}: 2 green, 0 red\.$/);
  // The Result files of both rows are no change: a second call is clean too.
  const again = call(dir, ['run', 'locked']);
  assert.equal(again.status, 0, again.out);
  assert.match(again.lines.at(-1), /on [0-9a-f]{12}: 2 green, 0 red\.$/);
  assert.deepEqual([calls(dir, 'unit').slice(0, 1), calls(dir, 'e2e').slice(0, 1)],
    [[['tests/a.test.js']], [['e2e/a.spec.js', '--trace']]]);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.criterion, one.counts.tests]),
    [['ac-1', 1], ['ac-2', 1]]);
  // A check whose Result file the run of its row does not write is red, though the other
  // row wrote its file.
  fs.rmSync(path.join(dir, 'out'), { recursive: true });
  write(dir, 'tool/args.js', ARGS.replace("'out/' + name + '.xml'",
    "'out/' + (name === 'e2e' ? 'unit' : name) + '.xml'"));
  const lost = call(dir, ['run', 'locked']);
  assert.equal(lost.status, 1, lost.out);
  assert.match(lost.lines.at(-1), /: 1 green, 1 red\.$/);
});

test('run locked: names a path run targeted does not take, and where commands differ', () => {
  // A new checkout whose plan has a long targeted command, with one lock stored once.
  const long = 'node tool/runner.js --reporter=verbose --config tool/runner.config.js --bail';
  const dir = checkout(PLAN({ targeted:
    `| targeted | \`${long}\` | \`**\` | \`out/junit.xml\` | junit | none | repository: \`package.json\` |` }));
  const body = (sum, error) => `if (require('../src/a.js').add(${sum}) !== ${error[1]}) ` +
    `throw new Error('${error[0]}');\n`;
  write(dir, '-tests/id.test.js', body('2, 2', ['x', 4]));
  write(dir, 'tests/ac2.test.js', body('0, 1', ['y', 1]));
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'checks');
  lockOf(dir, [{ checks: [
    { criterion: 'ac-1', path: '-tests/id.test.js', command: 'node tool/runner.js x' },
    { criterion: 'ac-2', path: 'tests/ac2.test.js', command: `${long} tests/ac2.test.js --x` },
  ] }]);
  const got = call(dir, ['run', 'locked']);
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Rename the check of ac-1 to a path that does not ' +
    'start with -, then lock again.', '  The test tool reads -tests/id.test.js as an option, so ' +
    'the check did not run.']);
  const built = `${long} tests/ac2.test.js`;
  const from = built.length - 20;
  assert.ok(got.lines.includes(`  The lock has "...${built.slice(from)} --x", not ` +
    `"...${built.slice(from)}", so the check did not run.`), got.out);
});

test('every kind of run in a run reads the build plan of qory.start_artifacts only', () => {
  const dir = lockedCheckout();
  // A run is a harness home whose inputs.json has qory.run_id; QORY_RUN_ID alone makes none.
  // run locked there reads that file, as its tests list, so the other kinds stop here.
  const plugin = composed.runHome(fs.mkdtempSync(path.join(tmp, 'kinds-')));
  const stop = /^(Give --inputs|Run Plan implementation)/;
  for (const kind of ['targeted', 'lint', 'types', 'build']) {
    const argv = ['run', kind];
    // With no --inputs, also with --artifacts, the plan of the session counts for none.
    for (const artifacts of [[], ['--artifacts', '.qory/artifacts']]) {
      const got = call(dir, [...argv, ...artifacts], { plugin });
      assert.equal(got.status, 3, got.out);
      assert.deepEqual(got.lines.slice(0, 2), ['Give --inputs $QORY_HARNESS_HOME/inputs.json ' +
        'to read the build plan the run started with.', '  In a run, the build plan comes ' +
        'from qory.start_artifacts only, so no other folder counts.']);
    }
    // An empty start_artifacts is a run with no store: the plan of the session counts.
    const empty = inputsFile({ qory: { harness_extensions: {}, start_artifacts: '' } });
    const got = call(dir, [...argv, '--inputs', empty], { plugin });
    if (kind === 'targeted') assert.equal(got.status, 0, got.out);
    assert.ok(!stop.test(got.lines[0]), got.out);
    // The folder that qory pulled at the start counts, and outside a run the session folder.
    const pinned = call(dir, [...argv, '--inputs',
      inputsFile({ qory: { harness_extensions: {} } })], { plugin });
    if (kind === 'targeted') assert.equal(pinned.status, 0, pinned.out);
    assert.ok(!stop.test(pinned.lines[0]), pinned.out);
    const outside = call(dir, argv);
    if (kind === 'targeted') assert.equal(outside.status, 0, outside.out);
    assert.ok(!stop.test(outside.lines[0]), outside.out);
  }
});

test('a run reads the plan of its snapshot, and with a snapshot with no plan runs qory.yaml\'s ' +
  'test command', () => {
  const dir = lockedCheckout();
  const env = { QORY_RUN_ID: 'run-1' };
  // The snapshot has the plan; the session's folder has another targeted command, which
  // counts for none.
  const snap = snapshot(dir);
  const failing = '`node -e "process.exit(7)"`';
  write(dir, '.qory/artifacts/build-plan/main/v1/build-plan.md', PLAN({ targeted:
    `| targeted | ${failing} | \`**\` | \`out/junit.xml\` | junit | none | repository: \`package.json\` |` }));
  const pinned = call(dir, ['run', 'targeted', '--inputs',
    inputsFile({ qory: { harness_extensions: {}, start_artifacts: snap } })], { env });
  assert.equal(pinned.status, 0, pinned.out);
  // A snapshot whose index lists no artifact has no build plan: run targeted runs the test
  // command of qory.yaml, which sets none here.
  const bare = path.join(tmp, `start-bare-${++count}`);
  fs.mkdirSync(bare, { recursive: true });
  fs.writeFileSync(path.join(bare, 'index.json'), JSON.stringify({ version: 1, artifacts: [] }));
  const none = call(dir, ['run', 'targeted', '--inputs',
    inputsFile({ qory: { harness_extensions: {}, start_artifacts: bare } })], { env });
  assert.equal(none.status, 0, none.out);
  assert.match(none.lines.at(-1), /: qory\.yaml sets no test command\.$/);
  // A file without the member start_artifacts is a fault.
  const missing = call(dir, ['run', 'targeted', '--inputs', inputsFile({ qory: {
    harness_extensions: {}, start_commits: [] } }, { bare: true })], { env });
  assert.equal(missing.status, 3, missing.out);
  assert.deepEqual(missing.lines.slice(0, 2), ['Give --inputs the inputs.json that qory wrote ' +
    'for the run.', '  inputs.json has no member qory.start_artifacts, which qory writes, so the ' +
    'start of the run is unknown.']);
});

test('run locked: the newest lock that no cancelled run wrote counts, and no lock exits 3', () => {
  const dir = checkout();
  assert.match(call(dir, ['run', 'locked']).lines[0], /^Pull the artifacts, then run locked again\.$/);
  write(dir, 'tests/ac1.test.js', "if (require('../src/a.js').add(2, 2) !== 4) throw new Error('ac-1');\n");
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'checks');
  const check = { criterion: 'ac-1', path: 'tests/ac1.test.js', command: 'node tool/runner.js tests/ac1.test.js' };
  lockOf(dir, [{ checks: [check] }, { checks: [{ ...check, sha: 'c'.repeat(64) }], cancelled: true }]);
  const got = call(dir, ['run', 'locked']);
  assert.equal(got.status, 0, got.out);
  assert.equal(lastRecord(dir).lock, 1);
  const inputs = inputsFile(ofInputs({ targeted_checks: 2 }));
  assert.equal(call(dir, ['run', 'locked', '--inputs', inputs]).status, 0);
  assert.equal(lastRecord(dir).limit_minutes, 2);
});

// ---- the cap of the Bash call --------------------------------------------------------------

test('cap: a command that would run past the cap of the Bash call stops 60 seconds before it, with its record and red line', () => {
  // The cap is 61.5 s from the call, so the commands stop after 1.5 s, far below their limit.
  const capMs = 61500;
  const dir = lockedCheckout();
  const started = Date.now();
  const got = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'sleep' }, capMs });
  assert.ok(Date.now() - started < 20000, 'the command ran to its limit');
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Give run targeted fewer files, or make the targeted command faster.',
    '  The script stopped it 60 seconds before the cap of the Bash call.']);
  assert.match(got.lines.at(-1), /^Ran targeted on [0-9a-f]{12}: red\.$/);
  assert.deepEqual([lastRecord(dir).state, lastRecord(dir).timed_out, lastRecord(dir).limit_minutes], ['red', true, 5]);
  write(dir, 'tool/lint.js', 'setInterval(() => {}, 1000);\n');
  const lint = call(dir, ['run', 'lint', '--inputs', inputsFile(commandsIn(LINT))], { capMs });
  assert.equal(lint.lines[0], 'Split the lint command into faster commands.');
  sh(dir, 'checkout', '-q', 'tool/lint.js');
  // Both locked checks share the call's time: the first stops at the reserve, the second
  // does not run.
  const locked = call(dir, ['run', 'locked'], { env: { FAKE_MODE: 'sleep' }, capMs });
  assert.equal(locked.status, 1, locked.out);
  assert.deepEqual(locked.lines.slice(0, 4), ['Give run locked fewer criteria, then run the others in another call.',
    '  The script stopped it 60 seconds before the cap of the Bash call.',
    'Run locked again for ac-2, in fewer checks per call.',
    '  1 check did not run: the call ran out of time, 60 seconds before the cap of the Bash call.']);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.criterion, one.state, one.reasons[0]]), [
    ['ac-1', 'red', 'Give run locked fewer criteria, then run the others in another call.'],
    ['ac-2', 'red', 'not run: the call ran out of time'],
  ]);
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = () => { for (;;); };'));
  const probe = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js'], { capMs: 63000 });
  assert.equal(probe.status, 4, probe.out);
  assert.deepEqual(probe.lines.slice(0, 2), ['Probe a faster test file.',
    '  With the patch, the check ran until 60 seconds before the cap of the Bash call, so the probe proves nothing.']);
});

test('cap: with no cap of a shell call, or a high one, a call stops only at the limit of its command', () => {
  // The call started 2 hours ago. The highest cap is past the most time of a timer of Node.
  const callStart = Date.now() - 2 * 60 * 60 * 1000;
  const dir = lockedCheckout();
  const long = 2 ** 40;
  for (const capMs of [undefined, null, long]) {
    const got = call(dir, ['run', 'locked'], { capMs, callStart });
    assert.equal(got.status, 0, got.out);
    const slow = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'sleep' }, minuteMs: 100, capMs, callStart });
    assert.equal(slow.lines[1], '  It ran past its limit of 5 minutes and was stopped.', slow.out);
  }
  // With the cap of an hour, no check of that call has time left.
  const over = call(dir, ['run', 'locked'], { capMs: 3600000, callStart });
  assert.equal(over.status, 1, over.out);
  assert.match(over.out, /did not run: the call ran out of time, 60 seconds before the cap of the Bash call\./);
});

test('cap: each skill gives the calls the longest timeout of the tool, and no skill or agent a number for it', () => {
  const texts = Object.fromEntries(fs.readdirSync(MODULES, { recursive: true })
    .filter((file) => file.endsWith('.md'))
    .map((file) => [file, fs.readFileSync(path.join(MODULES, file), 'utf8').replace(/\s+/g, ' ')]));
  for (const skill of ['running-checks', 'workflow-fix-failed-checks', 'workflow-implement-fast-track',
    'workflow-implement-plan', 'workflow-resolve-conflicts', 'workflow-write-acceptance-checks',
    'writing-acceptance-checks']) {
    assert.match(texts[`software-factory/skills/${skill}/SKILL.md`],
      /Bash call.{0,50} the longest timeout that the tool takes/, skill);
  }
  for (const [file, text] of Object.entries(texts)) assert.doesNotMatch(text, /3600000|3600 s\b/, file);
});

// ---- probe -------------------------------------------------------------------------------

const PATCH = (from, to) => [
  'diff --git a/src/a.js b/src/a.js', '--- a/src/a.js', '+++ b/src/a.js', '@@ -1 +1 @@',
  `-${from}`, `+${to}`, '',
].join('\n');

test('probe: a planted fault that the tests catch, one that they miss, and the copy is gone', () => {
  const dir = checkout();
  const reports = path.join(dir, '.qory/artifacts/.reports');
  fs.mkdirSync(reports, { recursive: true });
  write(dir, '.qory/artifacts/.reports/caught.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  write(dir, '.qory/artifacts/.reports/missed.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => b + a;'));
  const caught = call(dir, ['probe', '.qory/artifacts/.reports/caught.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(caught.status, 0, caught.out);
  assert.match(caught.lines.at(-1), /^The tests catch the planted fault: "tests\/a\.test\.js" turns red with the patch on [0-9a-f]{12}\./);
  assert.deepEqual([lastRecord(dir).before, lastRecord(dir).after, lastRecord(dir).state], ['green', 'red', 'caught']);
  const missed = call(dir, ['probe', '.qory/artifacts/.reports/missed.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(missed.status, 0, missed.out);
  assert.equal(missed.lines[0], 'Report the planted fault as a proof: the tests miss it.');
  assert.match(missed.lines.at(-1), /^The tests miss the planted fault: "tests\/a\.test\.js" stays green with the patch on [0-9a-f]{12}\.$/);
  assert.equal(lastRecord(dir).state, 'missed');
  assert.equal(fs.readFileSync(path.join(dir, 'src/a.js'), 'utf8'), 'exports.add = (a, b) => a + b;\n');
  assert.equal(sh(dir, 'status', '--porcelain'), '');
  assert.deepEqual(fs.readdirSync(temporary).filter((name) => name.startsWith('qory-probe-')), []);
});

test('probe: a patch of the check, a patch outside the artifact folder and a red check stop it', () => {
  const dir = checkout();
  write(dir, '.qory/artifacts/check.patch', [
    'diff --git a/tests/a.test.js b/tests/a.test.js', '--- a/tests/a.test.js', '+++ b/tests/a.test.js', '@@ -1 +1 @@',
    "-if (require('../src/a.js').add(1, 2) !== 3) throw new Error('add');", '+', '',
  ].join('\n'));
  const check = call(dir, ['probe', '.qory/artifacts/check.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(check.status, 3);
  assert.match(check.lines[0], /^Plant the fault in the code, not in "tests\/a\.test\.js"/);
  write(dir, 'outside.patch', PATCH('a', 'b'));
  assert.match(call(dir, ['probe', 'outside.patch', 'targeted', 'tests/a.test.js']).lines[0], /^Write the patch to a file of at most 256 KiB in the artifact folder, then probe again\.$/);
  fs.rmSync(path.join(dir, 'outside.patch'));
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a * b;'));
  const red = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js'], { env: { FAKE_MODE: 'zero' } });
  assert.equal(red.status, 4);
  assert.equal(red.lines[1], '  Without the patch "tests/a.test.js" is red, so the probe proves nothing.');
  assert.equal(call(dir, ['probe', '.qory/artifacts/p.patch', 'locked', 'ac-1']).status, 2);
});

test('probe: the copy has no repository, and a link out of the copy, not into the checkout, is kept', () => {
  const dir = checkout();
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  const head = sh(dir, 'rev-parse', 'HEAD');
  const marker = path.join(tmp, `git-status-${count}`);
  const got = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js'], { env: { FAKE_MODE: 'git', FAKE_COUNT: marker } });
  assert.equal(got.status, 0, got.out);
  assert.notEqual(fs.readFileSync(marker, 'utf8'), '0');
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  fs.symlinkSync('../..', path.join(dir, 'lib-up'));
  sh(dir, 'add', 'lib-up');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'link');
  const out = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(out.status, 0, out.out);
});

test('probe: a link to a system file is kept; a link into the checkout or its .git, or to no file, stops it', () => {
  const dir = checkout();
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  // A virtual environment that git ignores, whose interpreter links to a file of the system.
  fs.appendFileSync(path.join(dir, '.gitignore'), '.venv/\n');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-am', 'venv');
  fs.mkdirSync(path.join(dir, '.venv/bin'), { recursive: true });
  const system = fs.realpathSync(process.execPath);
  fs.symlinkSync(system, path.join(dir, '.venv/bin/python'));
  const venv = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(venv.status, 0, venv.out);
  const commit = (message) => {
    sh(dir, 'add', '-A');
    sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', message);
  };
  fs.symlinkSync(path.join(dir, 'src/a.js'), path.join(dir, 'lib-in'));
  commit('into the checkout');
  const into = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(into.status, 3, into.out);
  assert.deepEqual(into.lines.slice(0, 2), ['Make the link "lib-in" relative, inside the checkout, then probe again.',
    '  The real path of "lib-in" is in the checkout or its .git folder, so a test in the copy could ' +
      'change them.']);
  fs.rmSync(path.join(dir, 'lib-in'));
  fs.symlinkSync(path.join(dir, '.git/config'), path.join(dir, 'lib-git'));
  commit('into .git');
  assert.match(call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']).lines[0],
    /^Make the link "lib-git" relative/);
  fs.rmSync(path.join(dir, 'lib-git'));
  fs.symlinkSync('no-such-file', path.join(dir, 'lib-gone'));
  commit('dangling');
  const gone = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(gone.status, 3, gone.out);
  assert.deepEqual(gone.lines.slice(0, 2), ['Remove the link "lib-gone", or make its target, then probe again.',
    '  "lib-gone" leads to no file, so a test in the copy could make one outside the copy.']);
  // A long name is cut on the first line, and whole on the line after it.
  const long = `lib-${'n'.repeat(200)}`;
  fs.rmSync(path.join(dir, 'lib-gone'));
  for (const [target, first] of [[path.join(dir, 'src/a.js'), 'Make the link'],
    ['no-such-file', 'Remove the link']]) {
    fs.rmSync(path.join(dir, long), { force: true });
    fs.symlinkSync(target, path.join(dir, long));
    commit(`long ${first}`);
    const got = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
    assert.equal(got.status, 3, got.out);
    assert.ok(got.lines[0].startsWith(`${first} "lib-nnn`), got.out);
    assert.ok(got.lines[0].length <= 100, `${got.lines[0].length}: ${got.lines[0]}`);
    // quote cuts a value at 80 characters, so the line after it has more of the name.
    assert.ok(got.lines[1].includes(`"${long.slice(0, 70)}`), got.out);
  }
});

test('run, then diff and probe: an untracked result file is no change', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  assert.equal(call(dir, ['freeze', 'deliverable:d-1']).status, 0);
  assert.equal(call(dir, ['run', 'targeted']).status, 0);
  // The run removed the file that it made, and a tool that runs outside the verb leaves one.
  assert.ok(!fs.existsSync(path.join(dir, 'out/junit.xml')));
  write(dir, 'out/junit.xml', '<testsuites/>\n');
  assert.equal(call(dir, ['diff', '--from', start]).status, 0);
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => b + a;', 'exports.add = (a, b) => a - b;'));
  assert.equal(call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']).status, 0);
});

test('run: the stop reaches the process group, exit 126 is red, and a plan with no targeted command is red', () => {
  const marker = path.join(tmp, `left-${count + 1}`);
  const background = `node -e "setTimeout(() => require('fs').writeFileSync('${marker}', 'x'), 1500)" & true`;
  const dir = checkout(PLAN({
    targeted: '| targeted | none | none | none | none | none | No tests. |',
  }));
  const inputs = inputsFile(commandsIn({ lint: background, types: './tool/lint.js' }));
  assert.equal(call(dir, ['run', 'lint', '--inputs', inputs]).status, 0);
  const until = Date.now() + 2500;
  while (Date.now() < until) { /* wait past the background timer */ }
  assert.ok(!fs.existsSync(marker), 'a process of the group outlived the command');
  const notExecutable = call(dir, ['run', 'types', '--inputs', inputs]);
  assert.equal(notExecutable.status, 1);
  assert.equal(notExecutable.lines[1], '  The shell exited 126, so the program does not exist or cannot run.');
  const none = call(dir, ['run', 'targeted']);
  assert.equal(none.status, 1);
  assert.match(none.lines[0], /^Set a targeted command in ## Commands of the build plan/);
});

test('run targeted: no failed test runs alone with tests failed in 11 files, with no file, or once the limit ran out', () => {
  const dir = checkout();
  const many = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'many' } });
  assert.equal(many.status, 0);
  assert.deepEqual(many.lines.slice(2, 4), ['Fix each failed test: none ran again alone.',
    '  Tests failed in 11 files, and at most 10 files run again.']);
  assert.deepEqual(lastRecord(dir).reruns, []);
  const nofile = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'nofile' } });
  assert.equal(nofile.status, 0);
  assert.deepEqual(nofile.lines.slice(2, 4), ['Fix each failed test: none ran again alone.',
    '  The result file has no file below the checkout for a failed test.']);
  write(dir, 'tests/b.test.js', '\n');
  sh(dir, 'add', 'tests/b.test.js');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'b');
  const stuck = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'stuck' }, minuteMs: 300 });
  assert.equal(stuck.status, 0, stuck.out);
  assert.deepEqual(stuck.lines.slice(0, 3), ['Fix each failed test, or give run targeted fewer files.',
    '  The limit of 5 minutes ran out before the tests of "tests/a.test.js" finished when run alone.',
    '  The tests of "tests/b.test.js" did not run again alone.']);
  assert.equal(lastRecord(dir).reruns.length, 1);
});

test('run targeted: a rerun that the limit stopped did not finish, and is red', () => {
  // Catches: a stopped rerun that the finding calls failed again, which sends a developer to a
  // fault that the test does not show.
  const dir = checkout();
  write(dir, 'tests/b.test.js', '\n');
  sh(dir, 'add', 'tests/b.test.js');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'b');
  const files = ['tests/a.test.js', 'tests/b.test.js'];
  const cut = call(dir, ['run', 'targeted', ...files], { env: { FAKE_MODE: 'cut' }, minuteMs: 600 });
  const late = ['Fix each failed test, or give run targeted fewer files.', '  The limit of 5 minutes ' +
    'ran out before the tests of "tests/b.test.js" finished when run alone.'];
  assert.equal(cut.status, 0, cut.out);
  assert.deepEqual(cut.lines.slice(0, 2), late);
  assert.ok(!cut.out.includes('failed again'), cut.out);
  assert.match(cut.lines.at(-1), /: red, \d+ tests?\.$/);
  assert.equal(lastRecord(dir).state, 'red');
  assert.deepEqual(lastRecord(dir).reruns, [{ file: files[0], state: 'green' },
    { file: files[1], state: 'red' }]);
  // Beside it, a file that failed again keeps its finding.
  const both = call(dir, ['run', 'targeted', ...files], { env: { FAKE_MODE: 'cutfail' }, minuteMs: 600 });
  assert.deepEqual(both.lines.slice(0, 4), ['Fix the failed tests of one file, then run targeted again.',
    '  The tests of "tests/a.test.js" failed again when run alone.', ...late]);
  // With a file left to run, each file has its finding: one failed again, one was stopped and
  // two did not run.
  for (const one of ['c', 'd']) write(dir, `tests/${one}.test.js`, '\n');
  sh(dir, 'add', 'tests');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'c');
  const four = [...files, 'tests/c.test.js', 'tests/d.test.js'];
  const left = '  The tests of "tests/c.test.js", "tests/d.test.js" did not run again alone.';
  const mixed = call(dir, ['run', 'targeted', ...four], { env: { FAKE_MODE: 'cutfail' }, minuteMs: 600 });
  assert.deepEqual(mixed.lines.slice(0, 5), ['Fix the failed tests of one file, then run targeted again.',
    '  The tests of "tests/a.test.js" failed again when run alone.', ...late, left]);
  assert.deepEqual(lastRecord(dir).reruns, files.map((file) => ({ file, state: 'red' })));
  // The file that never ends first.
  const first = call(dir, ['run', 'targeted', files[1], files[0], ...four.slice(2)],
    { env: { FAKE_MODE: 'cutfail' }, minuteMs: 600 });
  assert.equal(first.status, 0, first.out);
  assert.deepEqual(first.lines.slice(0, 3), [...late,
    '  The tests of "tests/a.test.js", "tests/c.test.js", "tests/d.test.js" did not run again alone.']);
  assert.ok(!first.out.includes('failed again'), first.out);
  assert.equal(lastRecord(dir).state, 'red');
  const capped = call(dir, ['run', 'targeted', ...files], { env: { FAKE_MODE: 'cut' }, capMs: 63000 });
  assert.equal(capped.lines[1], '  The call ran out of time, 60 seconds before the cap of the Bash ' +
    'call, before the tests of "tests/b.test.js" finished when run alone.', capped.out);
});

test('run targeted: a failed test runs alone only from the run\'s paths, and passes only under its name', () => {
  const dir = checkout();
  write(dir, 'tests/ok.test.js', '\n');
  sh(dir, 'add', 'tests/ok.test.js');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'ok');
  const counter = (name) => path.join(tmp, `${name}-${count}`);
  const other = call(dir, ['run', 'targeted', 'tests/a.test.js'], { env: { FAKE_MODE: 'other', FAKE_COUNT: counter('other') } });
  assert.equal(other.status, 0, other.out);
  assert.deepEqual(other.lines.slice(2, 4), ['Fix each failed test: none ran again alone.',
    '  The result file has a failed test in a file that is not a path of the run, or that git does not ' +
    'track.']);
  // With no path, a tracked file may run alone.
  assert.equal(call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'other', FAKE_COUNT: counter('tracked') } }).status, 0);
  const renamed = call(dir, ['run', 'targeted', 'tests'], { env: { FAKE_MODE: 'rename', FAKE_COUNT: counter('rename') } });
  assert.equal(renamed.status, 0, renamed.out);
  assert.deepEqual(lastRecord(dir).reruns, [{ file: 'tests/a.test.js', state: 'red' }]);
});

test('run targeted: counts of a testsuite that its testcase elements do not match are red', () => {
  const dir = checkout();
  const got = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'suite' } });
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Fix the JUnit XML that the targeted command writes to its ' +
    'Result file.', '  The Result file is out/junit.xml. The run is red: a testsuite element counts 2 ' +
    'for tests, and the testcase elements count 1.']);
});

test('junit: a mismatch of the counts, a failure outside a testcase, and elements in comments and CDATA', () => {
  const junit = require(JUNIT_LIB);
  assert.match(junit.counts('<testsuite failures="1"><testcase name="a"/></testsuite>').mismatch, /counts 1 for failures and errors, and the testcase elements count 0/);
  assert.match(junit.counts('<testsuite skipped="1"><testcase name="a"/></testsuite>').mismatch, /counts 1 for skipped/);
  assert.equal(junit.counts('<testsuite><testcase name="a"/><error message="crash"/></testsuite>').mismatch, 'a failure or error element is outside every testcase element');
  const hidden = junit.counts('<testsuite><!-- <testcase name="x"/> --><testcase name="a"><failure><![CDATA[<testcase name="y"/>]]></failure></testcase></testsuite>');
  assert.deepEqual([hidden.tests, hidden.failed, hidden.mismatch], [1, 1, null]);
  assert.equal(junit.counts('<testsuites tests="2"><testsuite tests="2"><testcase name="a"/><testcase name="b"/></testsuite></testsuites>').mismatch, null);
});

test('run: a lint command that runs past its limit has its whole process group stopped', () => {
  const marker = path.join(tmp, `timeout-${count + 1}`);
  const background = `node -e "setTimeout(() => require('fs').writeFileSync('${marker}', 'x'), 1500)" & sleep 30`;
  const dir = checkout();
  const inputs = inputsFile(commandsIn({ lint: background }));
  const got = call(dir, ['run', 'lint', '--inputs', inputs], { minuteMs: 30 });
  assert.equal(got.status, 1, got.out);
  assert.match(got.lines[0], /^Make the lint command faster/);
  const until = Date.now() + 2500;
  while (Date.now() < until) { /* wait past the background timer */ }
  assert.ok(!fs.existsSync(marker), 'a process of the group outlived the timeout');
});

test('run: a pattern in .git/info/exclude is red, and a bad path shows no key', () => {
  const dir = checkout();
  fs.appendFileSync(path.resolve(dir, sh(dir, 'rev-parse', '--git-path', 'info/exclude')), 'tests/setup.js\n');
  const got = call(dir, ['run', 'targeted']);
  assert.equal(got.status, 1, got.out);
  assert.equal(got.lines[0], EXCLUDED);
  assert.deepEqual([lastRecord(dir).state, lastRecord(dir).clean], ['red', false]);
  const bad = call(dir, ['run', 'targeted', `-${TOKEN}.js`]);
  assert.equal(bad.status, 2);
  assert.ok(!bad.out.includes(TOKEN) && !bad.err.includes(TOKEN), bad.err);
  const masked = call(dir, ['run', 'targeted', `tests/${TOKEN}.js`]);
  assert.ok(!JSON.stringify(lastRecord(dir)).includes(TOKEN) && !masked.out.includes(TOKEN));
});

test('run: the line that qory writes to .git/info/exclude is no finding', () => {
  const dir = checkout();
  for (const text of QORY_LINES) {
    exclude(dir, text);
    const got = call(dir, ['run', 'targeted', 'tests/a.test.js']);
    assert.equal(got.status, 0, `${JSON.stringify(text)}: ${got.out}`);
    assert.equal(lastRecord(dir).state, 'green');
  }
});

for (const [at, [text, shown]] of PATTERNS.entries()) {
  test(`run: pattern ${at + 1}, ${shown}, in .git/info/exclude is red`, () => {
    const dir = checkout();
    exclude(dir, `${text}\n`);
    const got = call(dir, ['run', 'targeted', 'tests/a.test.js']);
    assert.equal(got.status, 1, got.out);
    assert.deepEqual(got.lines.slice(0, 2), [EXCLUDED, `  ${shown}`]);
    const record = lastRecord(dir);
    assert.deepEqual([record.state, record.clean, record.reasons], ['red', false,
      [EXCLUDED, shown]]);
    assert.ok(!`${got.out}${JSON.stringify(record)}`.includes(TOKEN));
  });
}

test('run locked, diff and probe: a pattern in .git/info/exclude is the finding', () => {
  const dir = lockedCheckout();
  exclude(dir, '/.qory\ntests/setup.js\n');
  const locked = call(dir, ['run', 'locked']);
  assert.equal(locked.status, 1, locked.out);
  assert.deepEqual(lastRecord(dir).reasons, [EXCLUDED, '"tests/setup.js"']);
  const patch = PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;');
  write(dir, '.qory/artifacts/p.patch', patch);
  for (const [status, ...argv] of [[1, 'diff', '--from', sh(dir, 'rev-parse', 'HEAD')],
    [3, 'probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']]) {
    const got = call(dir, argv);
    assert.equal(got.status, status, got.out);
    assert.deepEqual(got.lines.slice(0, 2), [EXCLUDED, '  "tests/setup.js"'], argv[0]);
  }
  exclude(dir, '/.qory\n');
  assert.equal(call(dir, ['diff', '--from', sh(dir, 'rev-parse', 'HEAD')]).status, 0);
});

test('run locked and probe: the line that qory writes to .git/info/exclude is no finding', () => {
  const dir = lockedCheckout();
  exclude(dir, '/.qory\n');
  const locked = call(dir, ['run', 'locked']);
  assert.equal(locked.status, 0, locked.out);
  assert.equal(lastRecord(dir).state, 'green');
  const patch = PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;');
  write(dir, '.qory/artifacts/p.patch', patch);
  const probe = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(probe.status, 0, probe.out);
});

// The lines that qory writes to .git/info/exclude of a linked checkout, and the harness report
// that lists them in exclude_lines.
const LINKED = '/.qory\n/.claude/agents\n';
const EXCLUDED_LINK = [EXCLUDED, '  "/.claude/agents"'];
const listed = (dir, value) => write(dir, '.qory/harness-report.json',
  JSON.stringify({ version: 1, exclude_lines: value }));

test('scope and freeze: a line in exclude_lines of the report is no finding', () => {
  const dir = checkout();
  exclude(dir, LINKED);
  listed(dir, ['/.qory', '/.claude/agents']);
  write(dir, '.claude/agents/a.md', 'An agent.\n');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const scope = call(dir, ['scope', 'deliverable:d-1']);
  assert.equal(scope.status, 0, scope.out);
  const freeze = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(freeze.status, 0, freeze.out);
  assert.equal(sh(dir, 'show', '--name-only', '--format=', 'HEAD'), 'src/a.js');
});

test('run locked, run lint, diff, probe and revert-attempt: a line in exclude_lines of the report is no finding', () => {
  const dir = lockedCheckout();
  exclude(dir, LINKED);
  listed(dir, ['/.qory', '/.claude/agents']);
  write(dir, '.claude/agents/a.md', 'An agent.\n');
  const locked = call(dir, ['run', 'locked']);
  assert.equal(locked.status, 0, locked.out);
  assert.equal(lastRecord(dir).state, 'green');
  const lint = call(dir, ['run', 'lint']);
  assert.equal(lint.status, 0, lint.out);
  const diff = call(dir, ['diff', '--from', sh(dir, 'rev-parse', 'HEAD')]);
  assert.equal(diff.status, 0, diff.out);
  write(dir, '.qory/artifacts/p.patch',
    PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  const probe = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(probe.status, 0, probe.out);
  const { dir: tried, start } = attempted();
  exclude(tried, LINKED);
  listed(tried, ['/.qory', '/.claude/agents']);
  const reverted = call(tried, ['revert-attempt', '--base', start]);
  assert.equal(reverted.status, 0, reverted.out + reverted.err);
});

test('every verb in a run: a line in exclude_lines of the report is the finding', () => {
  // In a run, an agent can write the report, so the report in the checkout counts for nothing.
  const dir = lockedCheckout();
  exclude(dir, LINKED);
  listed(dir, ['/.qory', '/.claude/agents']);
  write(dir, '.qory/artifacts/p.patch',
    PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  const head = sh(dir, 'rev-parse', 'HEAD');
  const plugin = pluginIn(harnessHome({ start_commits: [{ path: dir, commit: head }],
    start_artifacts: snapshot(dir) }));
  const inputs = inputsOf(plugin);
  for (const argv of [['diff', '--from', head], ['run', 'lint', ...inputs],
    ['revert-attempt', '--base', head],
    ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js', ...inputs],
    ['scope', 'deliverable:d-1', ...inputs], ['freeze', 'deliverable:d-1', ...inputs]]) {
    const got = call(dir, argv, { plugin });
    // scope <step> and freeze <step> exit 0 with a finding, which their lines show.
    if (argv[0] === 'freeze') answered(got);
    else if (argv[0] === 'scope') assert.equal(got.status, 0, got.out);
    else assert.notEqual(got.status, 0, `${argv.join(' ')}: ${got.out}`);
    assert.deepEqual(got.lines.slice(0, 2), EXCLUDED_LINK, argv.join(' '));
  }
  // run locked in Verify, which reads the results of the steps that qory ran.
  const verify = verifyRun(dir);
  stepResults(dir, verify.folder);
  const locked = call(dir, ['run', 'locked'], verify);
  assert.notEqual(locked.status, 0, locked.out);
  assert.deepEqual(locked.lines.slice(0, 2), EXCLUDED_LINK, locked.out);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  // The same checkout outside a run, from a home with no inputs.json, passes.
  assert.equal(call(dir, ['diff', '--from', head]).status, 0);
});

test('diff: a home in which runId reads no run ID counts as a run', () => {
  const dir = lockedCheckout();
  exclude(dir, LINKED);
  listed(dir, ['/.qory', '/.claude/agents']);
  const head = sh(dir, 'rev-parse', 'HEAD');
  // A plugin folder in no home, and an inputs.json with no qory.run_id.
  for (const plugin of [NO_HOME, pluginIn(harnessHome({}, { 'inputs.json': '{"qory": {}}' }))]) {
    const got = call(dir, ['diff', '--from', head], { plugin });
    assert.notEqual(got.status, 0, `${plugin}: ${got.out}`);
    assert.deepEqual(got.lines.slice(0, 2), EXCLUDED_LINK, plugin);
  }
});

test('scope and freeze on the fast track: the report counts only outside a run', () => {
  const { dir, commit } = fastRepo({ track: 'Fast track: a document. Change the hours.\n\n' +
    `Reason: It keeps what the product does.\n\n## Commands\n\n${proposalText('', COMMAND_ROWS)
      .split('## Commands\n\n')[1]}` });
  exclude(dir, LINKED);
  listed(dir, ['/.qory', '/.claude/agents']);
  const file = path.join(dir, '.qory/in/inputs.json');
  const verbs = (inputs) => [['scope', '--plan', '--inputs', inputs],
    ['freeze', '--plan', '--inputs', inputs]];
  for (const argv of verbs(file)) {
    const got = call(dir, argv);
    assert.equal(got.status, 0, `${argv.join(' ')}: ${got.out}`);
  }
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.qory.run_id = 'run_1';
  const plugin = pluginIn(harnessHome({}, { 'inputs.json': JSON.stringify(data) }));
  for (const argv of verbs(inputsOf(plugin)[1])) {
    const got = call(dir, argv, { plugin });
    assert.notEqual(got.status, 0, `${argv.join(' ')}: ${got.out}`);
    assert.deepEqual(got.lines.slice(0, 2), EXCLUDED_LINK, argv.join(' '));
  }
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), commit);
});

test('diff: a line that exclude_lines of the report leaves out is the finding', () => {
  const dir = lockedCheckout();
  listed(dir, ['/.qory', '/.claude/agents']);
  for (const [text, shown] of [['/.claude/skills', '"/.claude/skills"'],
    ['/.claude/agents/', '"/.claude/agents/"'], ['/.claude/agent', '"/.claude/agent"'],
    ['/.claude/agents*', '"/.claude/agents*"'], [' /.claude/agents', '" /.claude/agents"'],
    ['/.claude/agents ', '"/.claude/agents "'], ['/.CLAUDE/agents', '"/.CLAUDE/agents"']]) {
    exclude(dir, `${LINKED}${text}\n`);
    const got = call(dir, ['diff', '--from', sh(dir, 'rev-parse', 'HEAD')]);
    assert.equal(got.status, 1, `${JSON.stringify(text)}: ${got.out}`);
    assert.deepEqual(got.lines.slice(0, 2), [EXCLUDED, `  ${shown}`], JSON.stringify(text));
  }
});

test('diff: with no list of lines in the report, only the lines that start with /.qory pass', () => {
  const dir = lockedCheckout();
  const report = path.join(dir, '.qory/harness-report.json');
  const reports = [() => {}, () => write(dir, '.qory/harness-report.json', '{"version": 1}'),
    () => listed(dir, '/.claude/agents'), () => listed(dir, null), () => listed(dir, {}),
    () => listed(dir, ['/.claude/agents', 2]), () => write(dir, '.qory/harness-report.json', '[]'),
    () => write(dir, '.qory/harness-report.json', '{"exclude_lines": ["/.claude/agents"]'),
    () => fs.mkdirSync(report),
    () => listed(dir, ['/.claude/agents', 'x'.repeat(1024 * 1024)])];
  for (const [at, make] of reports.entries()) {
    fs.rmSync(report, { recursive: true, force: true });
    make();
    exclude(dir, LINKED);
    const got = call(dir, ['diff', '--from', sh(dir, 'rev-parse', 'HEAD')]);
    assert.equal(got.status, 1, `report ${at + 1}: ${got.out}`);
    assert.deepEqual(got.lines.slice(0, 2), [EXCLUDED, '  "/.claude/agents"'], `report ${at + 1}`);
    exclude(dir, '/.qory\n/.qory/in/\n');
    const qory = call(dir, ['diff', '--from', sh(dir, 'rev-parse', 'HEAD')]);
    assert.equal(qory.status, 0, `report ${at + 1}: ${qory.out}`);
  }
  // An empty list keeps the lines that start with /.qory.
  fs.rmSync(report, { recursive: true, force: true });
  listed(dir, []);
  exclude(dir, '/.qory\n/.qory/in/\n');
  assert.equal(call(dir, ['diff', '--from', sh(dir, 'rev-parse', 'HEAD')]).status, 0);
  exclude(dir, LINKED);
  assert.equal(call(dir, ['diff', '--from', sh(dir, 'rev-parse', 'HEAD')]).status, 1);
});

test('limits: run reads the harness report at the top of the checkout, and never qory.yaml', () => {
  const dir = checkout();
  write(dir, 'qory.yaml', 'harness:\n  extensions:\n    software-factory:\n      command_limits_minutes: {targeted_checks: 2}\n');
  assert.equal(call(dir, ['run', 'targeted']).status, 0);
  assert.deepEqual([lastRecord(dir).limit_minutes, lastRecord(dir).limit_source], [5, 'no harness report']);
  write(dir, '.qory/harness-report.json', JSON.stringify(ofLimits({ targeted_checks: 3 })));
  const below = call(dir, ['run', 'targeted'], { cwd: path.join(dir, 'src'), artifacts: [path.join(dir, '.qory/artifacts')] });
  assert.equal(below.status, 0, below.out);
  assert.deepEqual([lastRecord(dir).limit_minutes, lastRecord(dir).limit_source], [3, '.qory/harness-report.json']);
});

test('settings: software-factory leaves BASH_MAX_TIMEOUT_MS to qory, which sets the cap', () => {
  const settings = JSON.parse(fs.readFileSync(path.join(MODULES, 'software-factory/settings/claude/settings.json'), 'utf8'));
  assert.equal(settings.env.BASH_MAX_TIMEOUT_MS, undefined);
});

test('diff: a link planted at a name of a temporary file does not send the write elsewhere', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  assert.equal(call(dir, ['freeze', 'deliverable:d-1']).status, 0);
  const head = sh(dir, 'rev-parse', 'HEAD');
  const folder = path.join(dir, '.qory/artifacts/.reports/diff');
  const file = path.join(folder, `${start.slice(0, 12)}..${head.slice(0, 12)}.diff`);
  const elsewhere = path.join(tmp, `elsewhere-${count}`);
  fs.mkdirSync(folder, { recursive: true });
  fs.symlinkSync(elsewhere, `${file}.${process.pid}.tmp`);
  assert.equal(call(dir, ['diff', '--from', start]).status, 0);
  assert.ok(!fs.existsSync(elsewhere));
  assert.match(fs.readFileSync(file, 'utf8'), /^diff --git a\/src\/a\.js/);
});

test('probe: the copy has the files of HEAD and the ignored dependency folders, without a .git at any depth', () => {
  const dir = checkout();
  write(dir, '.gitignore', '.qory/\nvendor/\nout/\n');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-am', 'ignore');
  write(dir, 'vendor/dep.js', 'exports.x = 1;\n');
  write(dir, 'vendor/x/.git', `gitdir: ${path.join(dir, '.git')}\n`);
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  const marker = path.join(tmp, `copy-${count}`);
  const got = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js'], { env: { FAKE_MODE: 'copy', FAKE_COUNT: marker } });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(marker, 'utf8')), ['vendor/dep.js', 'tests/a.test.js']);
});

test('probe: a link whose real path is in the checkout stops it, and a test that changes a ref proves nothing', () => {
  const dir = checkout();
  fs.mkdirSync(path.join(dir, 'a/b/c'), { recursive: true });
  fs.symlinkSync(dir, path.join(dir, 'a/b/c/x'));
  fs.symlinkSync('x/src', path.join(dir, 'a/b/c/e'));
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'links');
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  const out = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(out.status, 3, out.out);
  assert.match(out.lines[0], /^Make the link "a\/b\/c\/e" relative, inside the checkout/);
  sh(dir, 'rm', '-q', '-r', 'a');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'no links');
  const ref = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js'], { env: { FAKE_MODE: 'ref', FAKE_REPO: dir } });
  assert.equal(ref.status, 4, ref.out);
  assert.equal(ref.lines[0], 'Remove the code that changes the git repository from the tests, then probe again.');
  assert.match(ref.lines[1], /^  HEAD, a ref or the index changed/);
  assert.equal(lastRecord(dir).state, 'repository changed');
});

test('probe: a run with the patch that times out proves nothing, also for a patch that changes nothing', () => {
  const dir = checkout();
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => b + a;'));
  // Each run takes over 1 s; the limit of 5 minutes lasts 1.5 s here, so the second run gets
  // what the first left of the limit, and times out.
  const got = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js'], { env: { FAKE_MODE: 'pause', FAKE_PAUSE: '1000' }, minuteMs: 300 });
  assert.equal(got.status, 4, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Raise command_limits_minutes.targeted_checks in qory.yaml, or probe a faster test file.',
    '  With the patch, the check ran past the shared limit of 5 minutes, so the probe proves nothing.']);
  assert.deepEqual([lastRecord(dir).before, lastRecord(dir).state, lastRecord(dir).timed_out], ['green', 'no proof', true]);
  // A fault that makes the test hang proves nothing either: the run only ran out of time.
  write(dir, '.qory/artifacts/hang.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = () => { for (;;); };'));
  const hang = call(dir, ['probe', '.qory/artifacts/hang.patch', 'targeted', 'tests/a.test.js'], { minuteMs: 300 });
  assert.equal(hang.status, 4, hang.out);
  assert.equal(lastRecord(dir).state, 'no proof');
});

test('probe: a git status with the untracked cache in the checkout during the runs is no change', () => {
  const dir = checkout();
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  const index = path.join(dir, '.git/index');
  const before = fs.readFileSync(index);
  const got = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js'], { env: { FAKE_MODE: 'status', FAKE_REPO: dir } });
  assert.equal(got.status, 0, got.out);
  assert.notDeepEqual(fs.readFileSync(index), before);
});

test('junit: one pass over a file of unclosed elements, and a > inside an attribute', () => {
  const junit = require(JUNIT_LIB);
  const started = Date.now();
  junit.counts(`<testsuite>${'<testcase name="x">'.repeat(200000)}`);
  junit.counts(`<testsuite><testcase ${'a'.repeat(2000000)}`);
  assert.ok(Date.now() - started < 2000, `${Date.now() - started} ms`);
  assert.deepEqual(junit.counts('<testsuite><testcase name="a>b" file="t/a.js"><failure/></testcase><testcase name="c"/></testsuite>'),
    { tests: 2, failed: 1, skipped: 0, failures: [{ name: 'a>b', file: 't/a.js', classname: null,
      key: '\na>b', message: '' }],
      cases: [{ key: '\na>b', state: 'failed', file: 't/a.js', classname: null },
        { key: '\nc', state: 'passed', file: null, classname: null }], mismatch: null });
});

test('junit: a failure keeps the first line of its message', () => {
  const junit = require(JUNIT_LIB);
  const messages = (body) => junit.counts(`<testsuite><testcase classname="t/a.js">${body}` +
    '</testcase></testsuite>').failures[0].message;
  assert.equal(messages('<failure message="setup broke&#10;detail"/>'), 'setup broke');
  assert.equal(messages('<error type="E" message=" no &gt; line\nx">trace</error>'), 'no > line');
  assert.equal(messages('<failure message="a&#xA;b"/>'), 'a');
  assert.equal(messages('<failure>trace</failure>'), '');
});

// ---- the readers of result files, by format -------------------------------------------------

// READERS is the plugin folder of a home that composes every module of this checkout, whose
// modules ship the readers of result files.
const READERS = composed.compose(path.join(tmp, 'readers-home'));
const LIB = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/registry.cjs')).LIBRARY;
const REGISTRY = require(path.join(SKILL, 'lib/result-readers.cjs'))(LIB);
const READ = path.join(__dirname, 'testdata/result-readers');
// runnerOf returns the runner of lib/runner.cjs, with readers in place of the registry of
// lib/result-readers.cjs when it is given.
const runnerOf = (readers) => require(path.join(SKILL, 'lib/runner.cjs'))(LIB, readers);
// judgeOf returns the judgement of a run that exited exit and wrote text to out/junit.xml, read
// by the reader of format of the modules of READERS.
const judgeOf = (format, text, exit = 0, readers = undefined) => runnerOf(readers).judge({
  result: { exit }, before: null, after: { time: '1', sha256: 'a', text },
  resultFile: 'out/junit.xml', format, minutes: 5, plugin: READERS });
const PASSED = '<testsuite><testcase name="a"/><testcase name="b"/></testsuite>';
const MISMATCH = '<testsuite failures="1"><testcase name="a"/></testsuite>';
const MISMATCH_WHY = 'The run is red: a testsuite element counts 1 for failures and errors, and ' +
  'the testcase elements count 0.';
// NO_READER is the fix of a Result format of targeted that no module reads.
const NO_READER = 'Set the Result format of targeted in build-plan.md to gotest, junit, ' +
  'libtest, tap or trx.';

test('result readers: junit keeps the verdicts of the JUnit reader', () => {
  const reader = REGISTRY.readersOf(READERS).readerOf('junit');
  assert.equal(reader.counts, require(JUNIT_LIB).counts);
  assert.equal(reader.failureSkipsFile, true);
  const green = judgeOf('junit', PASSED);
  assert.equal(green.state, 'green');
  assert.deepEqual(green.findings, []);
  assert.equal(green.counts.tests, 2);
  const red = judgeOf('junit', '<testsuite><testcase name="a"><failure/></testcase>' +
    '<testcase name="b"/></testsuite>', 1);
  assert.equal(red.state, 'red');
  assert.deepEqual(red.findings, [['Fix the code or the test of each failed test, then run ' +
    'targeted again.\n1 of 2 tests failed.']]);
});

test('result readers: a format with no reader is red with the line of a missing reader', () => {
  for (const [format, shown] of [['xunit', '"xunit"'], ['toString', '"toString"']]) {
    const judged = judgeOf(format, PASSED);
    assert.equal(judged.state, 'red', String(format));
    assert.equal(judged.counts, null);
    assert.deepEqual(judged.findings, [[NO_READER, `The harness has no reader for ${shown}.`]]);
    assert.ok(judged.findings[0][0].length <= 100);
  }
  // A missing format is a fault of the code that calls judge, so judge throws.
  for (const format of [undefined, '', null, 3]) {
    assert.throws(() => judgeOf(format, PASSED), /^Error: The format of a result file is /);
  }
});

test('result readers: the lines of no suite and of a mismatch keep their JUnit words', () => {
  const none = judgeOf('junit', '<results><result name="a"/></results>');
  assert.equal(none.state, 'red');
  assert.deepEqual(none.findings, [['Make the targeted command write JUnit XML to its Result ' +
    'file.', 'The Result file out/junit.xml has no testsuite element, so no test counts.']]);
  const mismatch = judgeOf('junit', MISMATCH, 1);
  assert.equal(mismatch.state, 'red');
  assert.deepEqual(mismatch.findings, [['Fix the JUnit XML that the targeted command writes to ' +
    'its Result file.', 'The Result file is out/junit.xml. ' + MISMATCH_WHY]]);
});

test('result readers: judge reads the file with the reader of its format', () => {
  const fake = { name: 'Fake Lines', empty: 'has no fake line',
    counts: (text) => (text === 'none' ? null : { tests: 3, failed: 0, skipped: 0, failures: [],
      cases: [], mismatch: text === 'bad' ? 'a fake line is cut' : null }) };
  const readers = { ...REGISTRY, readersOf: () => ({ formats: ['fake'],
    readerOf: (format) => (format === 'fake' ? fake : null) }) };
  const green = judgeOf('fake', 'three fake lines', 0, readers);
  assert.equal(green.state, 'green');
  assert.equal(green.counts.tests, 3);
  assert.deepEqual(judgeOf('fake', 'none', 0, readers).findings, [['Make the targeted command ' +
    'write Fake Lines to its Result file.', 'The Result file out/junit.xml has no fake line, so ' +
    'no test counts.']]);
  assert.deepEqual(judgeOf('fake', 'bad', 0, readers).findings, [['Fix the Fake Lines that the ' +
    'targeted command writes to its Result file.', 'The Result file is out/junit.xml. The run is ' +
    'red: a fake line is cut.']]);
  assert.equal(judgeOf('junit', PASSED, 0, readers).findings[0][0], 'Set the Result format of ' +
    'targeted in build-plan.md to fake.');
});

test('result readers: run locked judges a check by its format, and an unknown one is red', () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'locked-'));
  fs.mkdirSync(path.join(dir, 'out'));
  const lockedOf = (at, format, text) => runnerOf().locked({ cwd: dir, criterion: 'ac-3',
    command: `printf '%s' '${text}' > out/r${at}.xml`, resultFile: `out/r${at}.xml`, format,
    minutes: 1, log: path.join(dir, `log-${at}.txt`), env: process.env, plugin: READERS });
  const unknown = lockedOf(1, 'xunit', PASSED);
  assert.equal(unknown.state, 'red');
  assert.deepEqual(unknown.findings, [['Ask a workspace member to fix the check for ac-3: Qory ' +
    'can\'t read its "xunit" results.']]);
  assert.throws(() => lockedOf(5, undefined, PASSED), /^Error: The format of a result file is /);
  assert.equal(fs.existsSync(path.join(dir, 'out/r5.xml')), false);
  assert.equal(lockedOf(2, 'junit', PASSED).state, 'green');
  assert.deepEqual(lockedOf(3, 'junit', '<results/>').findings, [['Report to a member: the ' +
    'locked check of ac-3 wrote no JUnit XML to the Result file.', 'The Result file out/r3.xml ' +
    'has no testsuite element, so no test counts.']]);
  assert.deepEqual(lockedOf(4, 'junit', MISMATCH).findings, [['Report to a member: the locked ' +
    'check of ac-3 wrote invalid JUnit XML.', MISMATCH_WHY]]);
});

// A test that vitest skips after a beforeAll of its file threw did not run because of that
// failure: its line names the failure, and no line asks to remove a skip.
test('judge: a skipped test of a file with a failed test did not run after the failure', () => {
  const HOOK = '<testsuite><testcase classname="t/a.js" name="t/a.js"><failure ' +
    'message="setup broke.&#10;at line 3"/></testcase><testcase classname="t/a.js" name="b">' +
    '<skipped/></testcase><testcase classname="t/a.js" name="c"><skipped/></testcase>' +
    '</testsuite>';
  assert.deepEqual(judgeOf('junit', HOOK, 1).findings, [
    ['Fix the failure in t/a.js, then run targeted again.\nIts 2 skipped tests did not run ' +
      'after a failure in the file: setup broke.']]);
  // A skip of another file is a skip, and one test that did not run has its own words.
  const mixed = HOOK.replace('name="c"><skipped/>', 'name="c" file="t/b.js"><skipped/>');
  assert.deepEqual(judgeOf('junit', mixed, 1).findings.map((one) => one[0].split('\n')[1]), [
    'A skipped test is red.',
    'Its skipped test did not run after a failure in the file: setup broke.']);
  // A second failure of the file keeps the line of failed tests.
  const second = HOOK.replace('name="c"><skipped/>', 'name="c"><failure/>');
  assert.deepEqual(judgeOf('junit', second, 1).findings.map((one) => one[0].split('\n')[1]), [
    '2 of 3 tests failed.',
    'Its skipped test did not run after a failure in the file: setup broke.']);
  // A key in the message is not shown.
  const key = HOOK.replace('setup broke.', `token ${TOKEN}`);
  assert.equal(judgeOf('junit', key, 1).findings[0][0].split('\n')[1],
    'Its 2 skipped tests did not run after a failure in the file.');
});

test('result readers: the schemas take a format by the pattern of a reader file', () => {
  // Catches: a schema that still lists the formats, or a reader whose name no schema takes.
  const patterns = [];
  const collect = (key, value) => {
    if (key === 'format' && value && value.pattern) patterns.push(value.pattern);
    return value;
  };
  for (const name of ['check-commands', 'acceptance-lock']) {
    JSON.stringify(JSON.parse(fs.readFileSync(path.join(SKILL, `schemas/${name}.schema.json`),
      'utf8')), collect);
  }
  const yaml = fs.readFileSync(path.join(MODULES, 'software-factory/process.yaml'), 'utf8');
  patterns.push(...[...yaml.matchAll(/"format": \{[^}]*"pattern": "([^"]+)"/g)]
    .map((one) => JSON.parse(`"${one[1]}"`)));
  assert.equal(patterns.length, 3);
  assert.equal(new Set(patterns).size, 1);
  const { formats } = REGISTRY.readersOf(READERS);
  assert.deepEqual(formats, ['gotest', 'junit', 'libtest', 'tap', 'trx']);
  assert.ok(formats.every((one) => new RegExp(patterns[0]).test(one)));
});

// readerModules returns the plugin folder of a home whose modules are core and, for each key
// of byModule, a module with each reader file of its value, by name, with that text.
let readerCount = 0;
function readerModules(byModule) {
  const modules = path.join(tmp, `reader-modules-${++readerCount}`, 'modules');
  fs.mkdirSync(path.join(modules, 'core'), { recursive: true });
  fs.writeFileSync(path.join(modules, 'core', 'qory-module.yaml'), 'name: core\n');
  for (const [name, readers] of Object.entries(byModule)) {
    fs.mkdirSync(path.join(modules, name, 'result-readers'), { recursive: true });
    for (const [file, text] of Object.entries(readers)) {
      fs.writeFileSync(path.join(modules, name, 'result-readers', file), text);
    }
  }
  return path.join(modules, 'core');
}
const LINES = "module.exports = { name: 'Lines', empty: 'has no line', counts: () => null };\n";
// trustedIn returns core's trusted list with the hash of the result-readers folder of each
// module of names in the home of plugin, as core lists the folders of the stack's modules.
const { readTrusted, treeHash } = require(path.join(MODULES,
  'core/skills/running-a-workflow/lib/registry.cjs'));
const trustedIn = (plugin, ...names) => [...readTrusted(), ...names.map((name) =>
  treeHash(path.join(plugin, '..', name, 'result-readers')))];

test('result readers: a module adds a format with one reader file', () => {
  // Catches: a reader that only shared code can add, or a file of another name that loads.
  const plugin = readerModules({ lines: { 'lines.cjs': LINES, 'Bad.cjs': LINES, 'x.js': LINES,
    'notes.md': 'no reader' } });
  const got = REGISTRY.readersOf(plugin, trustedIn(plugin, 'lines'));
  assert.deepEqual(got.formats, ['lines']);
  assert.equal(got.readerOf('lines').name, 'Lines');
  assert.equal(got.readerOf('junit'), null);
  // A plugin folder in no home has no reader.
  assert.deepEqual(REGISTRY.readersOf(path.join(tmp, 'no-home')).formats, []);
});

test('result readers: a module that core does not trust, or linked from outside, adds no reader',
  () => {
  // Catches: a module of the repository that ships code which judges its own run.
  const marker = path.join(tmp, `reader-loaded-${readerCount + 1}`);
  const plugin = readerModules({ repo: { 'lines.cjs': `require('fs').writeFileSync(${JSON.stringify(marker)}, '');\n${LINES}` } });
  const got = REGISTRY.readersOf(plugin);
  assert.deepEqual(got.formats, []);
  assert.equal(got.readerOf('lines'), null);
  assert.equal(fs.existsSync(marker), false);
  // Catches: a module linked into the home from outside the folder of core, which loads
  // although core's list has the hash of its folder.
  const outside = path.join(tmp, `reader-outside-${readerCount}`);
  fs.renameSync(path.join(plugin, '..', 'repo'), outside);
  fs.symlinkSync(outside, path.join(plugin, '..', 'repo'));
  assert.deepEqual(REGISTRY.readersOf(plugin, trustedIn(plugin, 'repo')).formats, []);
  assert.equal(fs.existsSync(marker), false);
  // The stack's own readers load from a home: their folder is in core's list.
  assert.deepEqual(REGISTRY.readersOf(READERS).formats, ['gotest', 'junit', 'libtest', 'tap',
    'trx']);
});

test('result readers: two modules with one format exit 3 and name both', () => {
  const plugin = readerModules({ alpha: { 'lines.cjs': LINES }, beta: { 'lines.cjs': LINES } });
  assert.throws(() => REGISTRY.readersOf(plugin, trustedIn(plugin, 'alpha', 'beta')),
    (error) => error instanceof LIB.Missing &&
    error.message === 'Remove result-readers/lines.cjs from the module alpha or the module beta.' &&
    error.more[0] === 'Both modules ship a reader of the format lines.');
});

test('result readers: a format with no reader names the formats, on the line of its fix', () => {
  const words = (formats) => REGISTRY.noReader('Set the Result format of targeted in ' +
    'build-plan.md to', '"xunit"', formats).split('\n');
  assert.deepEqual(words(['junit']), ['Set the Result format of targeted in build-plan.md to ' +
    'junit.', 'The harness has no reader for "xunit".']);
  const many = ['gotest', 'junit', 'libtest', 'tap', 'trx', 'nunit-xml', 'cucumber-json'];
  assert.deepEqual(words(many), ['Set the Result format of targeted in build-plan.md to a ' +
    'format that a module reads.', `The formats are ${many.slice(0, -1).join(', ')} or ` +
    'cucumber-json. The harness has no reader for "xunit".']);
  assert.deepEqual(words([]), ['Add a module that reads "xunit" results to the harness stack.',
    'The harness has no reader for "xunit".']);
});

// readerOf returns the reader of format in the modules of READERS, and fixture the text of its
// fixture in scripts/testdata/result-readers.
const readerOf = (format) => REGISTRY.readersOf(READERS).readerOf(format);
const fixture = (file) => fs.readFileSync(path.join(READ, file), 'utf8');
// summary returns the counts of text, read by the reader of format, with each failure's name,
// classname and file.
const summary = (format, text) => {
  const got = readerOf(format).counts(text);
  return got && { tests: got.tests, failed: got.failed, skipped: got.skipped,
    failures: got.failures.map((one) => [one.name, one.classname, one.file]),
    mismatch: got.mismatch };
};

test('result readers: gotest reads go test -json output, each subtest a test', () => {
  // The fixture is the output of go 1.27 for one passed, one skipped and one failed subtest.
  const text = fixture('gotest.json');
  const pkg = 'example.com/calc/calc';
  assert.deepEqual(summary('gotest', text), { tests: 5, failed: 2, skipped: 1,
    failures: [['TestSub/negative', pkg, null], ['TestSub', pkg, null]], mismatch: null });
  assert.equal(summary('gotest', ''), null);
  assert.equal(summary('gotest', '\n'), null);
  // A cut line, and a test that started and has no end, are mismatches.
  assert.equal(summary('gotest', text.slice(0, -20)).mismatch, 'line 26 is no event of go test -json');
  const open = text.split('\n').filter((line) => !line.includes('"Action":"skip"')).join('\n');
  assert.equal(summary('gotest', open).mismatch, 'the test TestLater started and has no pass, ' +
    'fail or skip');
  // A skip of a package with a failure stays a skip.
  assert.equal(readerOf('gotest').failureSkipsFile, false);
  assert.deepEqual(judgeOf('gotest', text, 1).findings.map((one) => one[0].split('\n')[0]), [
    'Remove the skip from the skipped test, or end the step as failed.',
    'Fix the code or the test of each failed test, then run targeted again.']);
});

test('result readers: libtest reads the text of cargo test, each binary a run', () => {
  const text = fixture('libtest.txt');
  assert.deepEqual(summary('libtest', text), { tests: 4, failed: 1, skipped: 1,
    failures: [['math::subtracts', null, null]], mismatch: null });
  assert.equal(summary('libtest', 'error: could not compile `calc`\n'), null);
  // A count of the result line that its test lines lack, and a run with no result line.
  assert.equal(summary('libtest', text.replace('1 passed; 1 failed', '2 passed; 1 failed'))
    .mismatch, 'a test result line counts 2 passed, 1 failed and 1 ignored, and its test lines ' +
    'count 1, 1 and 1');
  assert.equal(summary('libtest', text.split('\n').slice(0, 24).join('\n')).mismatch,
    'the run of 1 test has no test result line');
});

test('result readers: tap reads TAP 13 and 14, each top-level point a test', () => {
  // The fixture is the TAP of node --test 24, with a skip and a subtest.
  const text = fixture('tap.tap');
  assert.deepEqual(summary('tap', text), { tests: 4, failed: 1, skipped: 1,
    failures: [['subtracts', null, null]], mismatch: null });
  assert.equal(summary('tap', '# no tests\n'), null);
  assert.equal(summary('tap', 'TAP version 14\nok 1 - a # TODO later\nok 2 - b \\# c\n1..2\n')
    .skipped, 1);
  assert.equal(summary('tap', text.replace('1..4', '1..5')).mismatch,
    'the plan line counts 5 tests, and the file has 4 test points');
  assert.equal(summary('tap', text.replace(/^1\.\.4$/m, '')).mismatch,
    'the file has no plan line 1..N');
  assert.equal(summary('tap', `${text}Bail out! database down\n`).mismatch,
    'the file has a Bail out! line');
});

test('result readers: trx reads the TRX of dotnet test, with the class of each test', () => {
  const text = fixture('trx.trx');
  assert.deepEqual(summary('trx', text), { tests: 3, failed: 1, skipped: 1,
    failures: [['Calc.Tests.Subtracts', 'Calc.Tests', null]], mismatch: null });
  assert.equal(summary('trx', '<testsuite/>'), null);
  assert.equal(summary('trx', text.replace('total="3"', 'total="4"')).mismatch,
    'the Counters element counts 4 tests, and the UnitTestResult elements count 3');
  assert.equal(summary('trx', text.replace('error="0"', 'error="1"')).mismatch,
    'the Counters element counts 2 failures, and the UnitTestResult elements count 1');
});

// ---- rerun templates -------------------------------------------------------------------------

// planLib returns the library of lib/check-commands.cjs and lib/plan.cjs, which fill a command.
const planLib = () => {
  const lib = { ...LIB };
  Object.assign(lib, require(path.join(SKILL, 'lib/check-commands.cjs'))(lib));
  return Object.assign(lib, require(path.join(SKILL, 'lib/plan.cjs'))(lib));
};

test('rerun templates: rerunCommand puts each field in a positional parameter, as its quotes need', () => {
  const { rerunCommand } = planLib();
  assert.deepEqual(rerunCommand('node t.js {name}'),
    { command: 'node t.js "$3"', fields: ['name'] });
  assert.deepEqual(rerunCommand('t --file={file} "-k {classname}.{name}"'),
    { command: 't --file="$1" "-k ${2}.${3}"', fields: ['file', 'classname', 'name'] });
  assert.deepEqual(rerunCommand("go test -run '^{name}$' ./..."),
    { command: 'go test -run \'^\'"$3"\'$\' ./...', fields: ['name'] });
  // A placeholder after a $ or a backslash stays.
  assert.deepEqual(rerunCommand('echo ${name} \\{file}'),
    { command: 'echo ${name} \\{file}', fields: [] });
});

// beforeRerun returns plan with no column Rerun in its tables of commands, as a build plan
// written before that column has them.
const beforeRerun = (plan) => plan.split('\n').map((line) => {
  const cells = line.startsWith('|') ? line.slice(1, -1).split('|') : [];
  return cells.length === 7 ? `|${cells.filter((unused, at) => at !== 5).join('|')}|` : line;
}).join('\n');

test('rerun templates: a build plan without the column Rerun reads as Rerun none in each row',
  () => {
  // Catches: a stored plan of a version before the column, which each run verb refused with
  // exit 3, so the build stopped on a plan that a member had approved.
  const old = beforeRerun(PLAN());
  assert.ok(old.includes('| Result format | Source |') && !old.includes('Rerun'));
  assert.deepEqual(planLib().commandsOf(old).targeted,
    planLib().commandsOf(PLAN()).targeted.map((row) => ({ ...row, rerun: null })));
  assert.equal(planLib().commandsOf(old).targeted[0].source, 'repository: `package.json`');
  const dir = lockedCheckout({}, old);
  const lint = call(dir, ['run', 'lint', '--inputs', inputsFile(commandsIn(LINT))]);
  assert.equal(lint.status, 0, lint.out);
  const targeted = call(dir, ['run', 'targeted', 'tests/a.test.js']);
  assert.equal(targeted.status, 0, targeted.out);
  assert.match(targeted.lines.at(-1), /^Ran targeted on [0-9a-f]{12}: green, /);
  const locked = call(dir, ['run', 'locked', 'ac-2']);
  assert.equal(locked.status, 0, locked.out);
  assert.match(locked.lines.at(-1), /: 1 green, 0 red\.$/);
  // An approved proposal of the fast track reads the same.
  const fast = checkout();
  const lintFast = call(fast, ['run', 'lint', '--inputs', proposed(fast,
    beforeRerun(proposalText(FAST_TRACK, COMMAND_ROWS)), { commands: LINT })]);
  assert.equal(lintFast.status, 0, lintFast.out);
});

// rerunTool returns a checkout whose tool/junit.js writes out/r.xml: with no argument, a passed
// test and a failed test named failed, of the file tests/a.test.js unless noFile, and of the
// class classname; with arguments, one test named by its first argument, which passes unless
// still is set and never ends with hang, and each argument as a line of out/args.txt.
function rerunTool(failed, { noFile = false, still = false, hang = false, classname = 'suite' } = {}) {
  const dir = fs.mkdtempSync(path.join(tmp, 'rerun-'));
  fs.mkdirSync(path.join(dir, 'tool'));
  fs.mkdirSync(path.join(dir, 'out'));
  fs.writeFileSync(path.join(dir, 'tool', 'junit.js'), `const fs = require('fs');
const xml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const args = process.argv.slice(2);
if (${hang} && args.length) for (;;);
const file = ${noFile ? "''" : "' file=\"tests/a.test.js\"'"};
const one = (name, failed) => \`<testcase classname="${classname}" name="\${xml(name)}"\${file}>\` +
  (failed ? '<failure/>' : '') + '</testcase>';
const cases = args.length ? one(args[0], ${still}) : one('passed', false) + one(${JSON.stringify(failed)}, true);
if (args.length) fs.writeFileSync('out/args.txt', args.join('\\n'));
fs.writeFileSync('out/r.xml', '<testsuite>' + cases + '</testsuite>');
process.exit(cases.includes('<failure') ? 1 : 0);
`);
  return dir;
}

// rerunOf runs the targeted command of rerunTool in dir, with the rerun template rerun, where
// allowed tells whether a file may run alone.
const rerunOf = (dir, rerun, allowed = () => true, minuteMs = 60000) => require(path.join(SKILL, 'lib/runner.cjs'))(planLib()).targeted({
  cwd: dir, command: 'node tool/junit.js', resultFile: 'out/r.xml', format: 'junit', values: [],
  minutes: 1, minuteMs, logOf: (at) => path.join(dir, `log-${at}.txt`), env: bound({ ...ENV }),
  allowed, tests: ['tests/a.test.js'], rerun, plugin: READERS });

test('rerun templates: a failed test runs again alone with its name as one argument', () => {
  // Catches: a value of the result file read as shell text, so a test name runs a command.
  const evil = "x'; touch pwned; '$(touch pwned2)";
  const dir = rerunTool(evil);
  for (const rerun of ['node tool/junit.js {name}', "node tool/junit.js '{name}'",
    'node tool/junit.js "{name}"']) {
    const got = rerunOf(dir, rerun);
    assert.equal(got.state, 'green', JSON.stringify(got.findings));
    assert.deepEqual(got.reruns, [{ test: evil, state: 'green' }]);
    assert.equal(fs.readFileSync(path.join(dir, 'out/args.txt'), 'utf8'), evil, rerun);
  }
  assert.equal(fs.existsSync(path.join(dir, 'pwned')), false);
  assert.equal(fs.existsSync(path.join(dir, 'pwned2')), false);
  // The file and the class of the test fill their placeholders.
  rerunOf(dir, 'node tool/junit.js {name} {file} {classname}');
  assert.equal(fs.readFileSync(path.join(dir, 'out/args.txt'), 'utf8'),
    `${evil}\ntests/a.test.js\nsuite`);
});

test('rerun templates: a test that fails again alone, or lacks a field, is red', () => {
  const still = rerunOf(rerunTool('b', { still: true }), 'node tool/junit.js {name}');
  assert.equal(still.state, 'red');
  assert.deepEqual(still.findings, [['Fix the failed test, then run targeted again.',
    'The test "b" failed again when run alone.']]);
  // Catches: a rerun that the limit stopped, called a test that failed again.
  const cut = rerunOf(rerunTool('b', { hang: true }), 'node tool/junit.js {name}', undefined, 2000);
  assert.equal(cut.state, 'red');
  assert.equal(cut.findings.length, 1);
  assert.match(cut.findings[0][0], /^Fix each failed test, or raise /);
  assert.equal(cut.findings[0][1],
    'The limit of 1 minutes ran out before the test "b" finished when run alone.');
  // A failed test with no file runs by no template with {file}, and by none with no template.
  const dir = rerunTool('b', { noFile: true });
  const lacking = rerunOf(dir, 'node tool/junit.js {name} {file}');
  assert.equal(lacking.state, 'red');
  assert.deepEqual(lacking.findings.at(-1), ['Fix each failed test: none ran again alone.',
    'The result file has no file for a failed test, and the Rerun command has {file}.']);
  assert.deepEqual(lacking.reruns, []);
  assert.equal(rerunOf(dir, 'node tool/junit.js {name}').state, 'green');
  // Catches: a template with no {file} that runs a test from a file outside the run's paths.
  const outside = rerunOf(rerunTool('b'), 'node tool/junit.js {name}', () => false);
  assert.equal(outside.state, 'red');
  assert.deepEqual(outside.findings.at(-1), ['Fix each failed test: none ran again alone.',
    'The result file has a failed test in a file that is not a path of the run, or that git ' +
    'does not track.']);
  // Catches: a test with no file attribute whose classname is a path of tests, run by a
  // template with no {file} although that file may not run alone.
  const byClass = rerunOf(rerunTool('b', { noFile: true, classname: 'tests/a.test.js' }),
    'node tool/junit.js {name}', () => false);
  assert.equal(byClass.state, 'red');
  assert.deepEqual(byClass.findings.at(-1), outside.findings.at(-1));
  assert.deepEqual(byClass.reruns, []);
});

// ---- the build plan's Files ----------------------------------------------------------------

test('the build plan check refuses a Files cell that is no list of paths', () => {
  const lib = { quote: (text) => JSON.stringify(text) };
  const { filesCell } = require(path.join(SKILL, 'lib/plan.cjs'))(lib);
  const { paths, problem } = filesCell('`src/a.js`, lib/, `qory.yaml`');
  assert.deepEqual({ paths, problem }, { paths: ['src/a.js', 'lib/', 'qory.yaml'], problem: null });
  for (const cell of ['', '`a b.js`', '../x', '/etc/x', 'a//b', '-x', 'src/*.js']) {
    assert.notEqual(filesCell(cell).problem, null, cell);
  }
  // A name of a web framework, such as [locale], (shop), $id.tsx, [page=fruit] or a folder
  // that starts with -, is a part of a path.
  const names = ['app/[locale]/page.tsx', 'app/(shop)/cart.tsx', 'app/[id]/', 'routes/$id.tsx',
    'src/routes/fruits/[page=fruit]/+page.svelte', 'routes/posts/-components/x.tsx',
    'src/pages/{Product.name}.js', 'src/routes/index!.tsx', 'app/%5Fprivate/page.tsx'];
  const framework = filesCell(names.map((one) => `\`${one}\``).join(', '));
  assert.deepEqual([framework.paths, framework.problem], [names, null]);
  for (const cell of ['`-x/a.tsx`', '`a:b.ts`', '`a|b.ts`', '`a\\b.ts`', '`a?.ts`']) {
    assert.notEqual(filesCell(cell).problem, null, cell);
  }
});

// ---- the start of the run, --artifacts and --plan ----------------------------------------

// snapshot copies the artifact folder of dir to a new folder outside the checkout, as qory
// pulls the build plans at the start of a run, and returns its path.
function snapshot(dir) {
  count += 1;
  const folder = path.join(tmp, `start-artifacts-${count}`);
  fs.cpSync(path.join(dir, '.qory/artifacts'), folder, { recursive: true });
  return folder;
}

// commitFiles writes files, by path, to dir and commits them with message.
function commitFiles(dir, message, files) {
  for (const [file, text] of Object.entries(files)) write(dir, file, text);
  sh(dir, 'add', '-A', '--', ...Object.keys(files));
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', message);
  return sh(dir, 'rev-parse', 'HEAD');
}

// started returns the path of an inputs.json whose qory.start_commits has the checkout at
// where, a path of dir, with commit, and whose qory.start_artifacts is artifacts when set.
const started = (where, commit, artifacts) => inputsFile({ qory: {
  harness_extensions: {},
  start_commits: [{ path: path.join(tmp, 'elsewhere'), commit: 'a'.repeat(40) }, { path: where, commit }],
  ...(artifacts ? { start_artifacts: artifacts } : {}),
} });

// clean clones dir into a new folder, as qory copies the commits before its push.
function clean(dir) {
  count += 1;
  const copy = path.join(tmp, `clean-${count}`);
  const ran = childProcess.spawnSync('git', ['clone', '-q', '--no-local', dir, copy], { encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  return copy;
}

test('scope --plan: checks against the Files of every deliverable, and takes a step or --plan', () => {
  const dir = checkout();
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  write(dir, 'qory.yaml', 'harness: {modules: []}\n');
  const both = call(dir, ['scope', '--plan']);
  assert.equal(both.status, 0, both.out);
  assert.deepEqual(both.lines, ['Passed: 2 changed paths in the files of the build plan.']);
  answered(call(dir, ['scope', 'deliverable:d-1']));
  write(dir, 'src/b.js', 'exports.b = 1;\n');
  const got = call(dir, ['scope', '--plan']);
  assert.equal(got.status, 1);
  assert.deepEqual(got.lines.slice(0, 3), ['Undo the change to "src/b.js": it is outside the scope.',
    '  The scope is the files of the build plan, which build plan version 1 lists as:',
    '  src/a.js, lib/, qory.yaml, hooks/.']);
  for (const argv of [['scope'], ['freeze'], ['scope', '--plan', 'deliverable:d-1'], ['scope', '--plan', '--plan'],
    ['scope', '--plan', '--artifacts'], ['freeze', '--plan', '--artifacts', 'a', '--artifacts', 'b'],
    ['run', 'lint', '--artifacts'], ['probe', 'p.patch', 'targeted', 'tests/a.test.js', '--artifacts', '--inputs']]) {
    assert.equal(call(dir, argv).status, 2, argv.join(' '));
  }
});

test('--artifacts: a newer build plan version in the artifact folder of the session changes nothing', () => {
  const dir = checkout();
  const start = snapshot(dir);
  // The agent writes a wider version 2 and lists it in the index.json of the session.
  write(dir, '.qory/artifacts/build-plan/main/v2/build-plan.md', PLAN({ targeted: NO_TOOL })
    .replace('`src/a.js`, `lib/`', '`src/a.js`, `tool/`'));
  pulled(dir, 2);
  write(dir, 'tool/lint.js', 'process.exitCode = 0; // changed\n');
  assert.equal(call(dir, ['scope', 'deliverable:d-1']).status, 0);
  const got = call(dir, ['scope', 'deliverable:d-1', '--artifacts', start]);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines[1], /which build plan version 1 lists as src\/a\.js, lib\/\.$/);
  answered(call(dir, ['freeze', 'deliverable:d-1', '--artifacts', start]));
  // run reads the command of version 1, and writes its record to the folder of the session.
  sh(dir, 'checkout', '--', 'tool/lint.js');
  assert.equal(call(dir, ['run', 'targeted']).status, 1);
  assert.equal(call(dir, ['run', 'targeted', '--artifacts', start]).status, 0);
  assert.equal(lastRecord(dir).build_plan, 1);
  assert.ok(!fs.existsSync(path.join(start, '.reports')));
  // qory.start_artifacts in inputs.json counts as --artifacts.
  const inputs = inputsFile({ qory: { harness_extensions: {}, start_artifacts: start } });
  assert.equal(call(dir, ['run', 'targeted', '--inputs', inputs]).status, 0);
  assert.equal(lastRecord(dir).build_plan, 1);
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  assert.equal(call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js', '--inputs', inputs]).status, 0);
  assert.equal(lastRecord(dir).build_plan, 1);
  // A path to the same folder by a link agrees with it; another folder exits 3.
  fs.symlinkSync(start, `${start}-link`);
  assert.equal(call(dir, ['run', 'targeted', '--inputs', inputs, '--artifacts', `${start}-link`]).status, 0);
  const other = call(dir, ['run', 'lint', '--inputs', inputs, '--artifacts', '.qory/artifacts']);
  assert.equal(other.status, 3);
  assert.equal(other.lines[0], 'Leave out --artifacts, or give it the folder of qory.start_artifacts in inputs.json.');
  assert.match(other.lines[1], /^  --artifacts is not the folder of qory\.start_artifacts, ".*"\.$/);
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs, '--artifacts', '.qory/artifacts']).status, 3);
  const none = call(dir, ['scope', 'deliverable:d-1', '--artifacts', path.join(tmp, 'no-such-folder')]);
  assert.equal(none.status, 3);
  assert.equal(none.lines[0], 'Give --artifacts the folder of the pulled build plans.');
  assert.match(none.lines[1], /^  ".*no-such-folder" is no folder\.$/);
  const gone = call(dir, ['run', 'lint', '--inputs', inputsFile({ qory: { harness_extensions: {}, start_artifacts: path.join(tmp, 'gone') } })]);
  assert.equal(gone.status, 3);
  assert.equal(gone.lines[0], 'Give --inputs the inputs.json that qory wrote for the run.');
  assert.match(gone.lines[1], /^  its qory\.start_artifacts, ".*gone", is no folder, so the start of the run is unknown\.$/);
  assert.equal(call(dir, ['run', 'lint', '--inputs', inputsFile({ qory: { harness_extensions: {}, start_artifacts: 'relative' } })]).status, 3);
});

test('start: an empty qory.start_artifacts reads the build plan from the session folder', () => {
  const dir = checkout();
  // Version 2 in the session folder runs the test tool by another command.
  write(dir, '.qory/artifacts/build-plan/main/v2/build-plan.md', PLAN({ targeted:
    '| targeted | `node ./tool/runner.js` | `**` | `out/junit.xml` | junit | none | x |' }));
  pulled(dir, 2);
  const inputs = inputsFile({ qory: { harness_extensions: {}, start_commits: [],
    start_artifacts: '' } });
  const got = call(dir, ['run', 'targeted', '--inputs', inputs]);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual([lastRecord(dir).build_plan, lastRecord(dir).command],
    [2, 'node ./tool/runner.js']);
  // probe reads the same version.
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;',
    'exports.add = (a, b) => a - b;'));
  const probed = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js',
    '--inputs', inputs]);
  assert.equal(probed.status, 0, probed.out);
  assert.equal(lastRecord(dir).build_plan, 2);
});

test('start: a relative qory.start_artifacts exits 3 with the fix', () => {
  const dir = checkout();
  for (const value of ['relative', '.', 'a/b']) {
    const got = call(dir, ['run', 'lint', '--inputs', inputsFile({ qory: {
      harness_extensions: {}, start_commits: [], start_artifacts: value } })]);
    assert.equal(got.status, 3, `${value}: ${got.out}`);
    assert.equal(got.lines[0], 'Give --inputs the inputs.json that qory wrote for the run.');
    assert.equal(got.lines[1], '  qory.start_artifacts in inputs.json is not an absolute ' +
      'path, so the start of the run is unknown.');
  }
});

test('start: no line shows a key or a secret value of the environment in a path or a commit', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const SECRET = 'opensesame-value-1234';
  // A secret value inside the real path of the top of the checkout, which the line shows. A
  // value that is the path of a file is a key file, not a key.
  const top = fs.realpathSync(dir).slice(1);
  const env = { APP_SECRET: SECRET, CHECKOUT_TOKEN: top };
  const masked = (got, value) => {
    assert.equal(got.status, 3, got.out);
    assert.ok(!got.out.includes(value), got.out);
    assert.match(got.out, /a path with a key in its name/);
  };
  // A key in the path of --artifacts, and a secret value in qory.start_artifacts.
  masked(call(dir, ['scope', '--plan', '--artifacts', path.join(tmp, `plans-${TOKEN}`)], { env }), TOKEN);
  const gone = inputsFile({ qory: { harness_extensions: {}, start_artifacts: path.join(tmp, `plans-${SECRET}`) } });
  masked(call(dir, ['run', 'lint', '--inputs', gone], { env }), SECRET);
  const other = inputsFile({ qory: { harness_extensions: {}, start_artifacts: path.join(tmp, `plans-${SECRET}`) } });
  fs.mkdirSync(path.join(tmp, `plans-${SECRET}`), { recursive: true });
  masked(call(dir, ['run', 'lint', '--inputs', other, '--artifacts', '.qory/artifacts'], { env }), SECRET);
  // The top of the checkout, whose path is a secret value, with no entry in start_commits.
  masked(call(dir, ['scope', '--plan', '--inputs', started(path.join(tmp, 'other'), start)], { env }), top);
  // A --base that is a secret value, with a start commit and without one.
  const base = call(dir, ['scope', '--plan', '--inputs', started(dir, start), '--base', 'f'.repeat(40)], { env: { BASE_KEY: 'f'.repeat(40) } });
  masked(base, 'f'.repeat(40));
  masked(call(dir, ['scope', '--plan', '--base', 'f'.repeat(40)], { env: { BASE_KEY: 'f'.repeat(40) } }), 'f'.repeat(40));
});

test('start_commits: the base of scope and freeze, which a fake remote branch does not move', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  commitFiles(dir, 'agent', { 'lib/k.js': `exports.k = '${TOKEN}';\n` });
  // The agent hides its commit behind a remote-tracking branch that it writes.
  sh(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  assert.equal(call(dir, ['freeze', 'deliverable:d-1']).status, 0);
  sh(dir, 'reset', '-q', '--hard', 'HEAD~1');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  // The start commit is matched by real path, so a link to the checkout counts as the checkout.
  fs.symlinkSync(dir, `${dir}-link`);
  const inputs = started(`${dir}-link`, start);
  for (const argv of [['freeze', 'deliverable:d-1', '--inputs', inputs], ['freeze', 'deliverable:d-1', '--base', start],
    ['scope', '--plan', '--inputs', inputs]]) {
    const got = call(dir, argv);
    assert.equal(got.status, argv[0] === 'scope' ? 1 : 0, `${argv.join(' ')}: ${got.out}`);
    assert.match(got.lines[0], /^Rewrite commit [0-9a-f]{12} without a key in "lib\/k\.js", line 1\.$/);
    assert.ok(!got.out.includes(TOKEN));
  }
  const scoped = call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs]);
  assert.deepEqual(scoped.lines.slice(-2), [`Scanned 1 commit since ${start.slice(0, 12)} for keys: 1 finding.`,
    'Checked 2 changed paths against the files of d-1: 0 outside.']);
});

test('start_commits: a --base other than the start commit, no entry, a bad commit or another history exit 3', () => {
  const dir = checkout();
  const first = sh(dir, 'rev-parse', 'HEAD');
  const start = commitFiles(dir, 'second', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  const later = commitFiles(dir, 'third', { 'lib/x.js': 'exports.x = 1;\n' });
  const inputs = started(dir, start);
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs]).status, 0);
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs, '--base', start]).status, 0);
  // --base takes a full commit id only.
  for (const base of [start.slice(0, 12), 'abcdef1']) {
    assert.equal(call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs, '--base', base]).status, 2, base);
  }
  for (const base of [first, later, 'f'.repeat(40)]) {
    const got = call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs, '--base', base]);
    assert.equal(got.status, 3, got.out);
    assert.equal(got.lines[0], 'Leave out --base, or give it the start commit in inputs.json.');
    assert.match(got.lines[1], new RegExp(`^  "${base}" is not ${start}, and another base widens`));
  }
  // A run with no work branch has an empty start_commits: scope and freeze take --base, or
  // no base, as without --inputs.
  // Catches: an empty list read as a list with no entry of the checkout, which stops a run.
  const branchless = inputsFile({ qory: { harness_extensions: {}, start_commits: [],
    start_artifacts: '' } });
  for (const verb of ['scope', 'freeze']) {
    const got = call(dir, [verb, 'deliverable:d-1', '--inputs', branchless, '--base', start]);
    assert.notEqual(got.lines[0], `Run ${verb} in a checkout that qory.start_commits in ` +
      'inputs.json lists.', got.out);
  }
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--inputs', branchless, '--base',
    start]).status, 0);
  // A read target, read_only true, is no checkout of the run; a read_only that is no boolean
  // is a fault.
  const target = (readOnly) => inputsFile({ qory: { harness_extensions: {},
    start_commits: [{ path: dir, commit: start, read_only: readOnly }] } });
  const read = call(dir, ['freeze', 'deliverable:d-1', '--inputs', target(true)]);
  assert.equal(read.status, 3, read.out);
  assert.equal(read.lines[0], 'Run freeze in a checkout that qory.start_commits in inputs.json ' +
    'lists.');
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--inputs', target(false)]).status, 0);
  const bad = call(dir, ['scope', 'deliverable:d-1', '--inputs', target('yes')]);
  assert.equal(bad.status, 3, bad.out);
  assert.deepEqual(bad.lines.slice(0, 2), ['Give --inputs the inputs.json that qory wrote for ' +
    'the run.', '  entry 1 of qory.start_commits has a read_only that is not true or false, so ' +
    'the start of the run is unknown.']);
  const none = call(dir, ['freeze', 'deliverable:d-1', '--inputs', started(path.join(tmp, 'other'), start)]);
  assert.equal(none.status, 3);
  assert.equal(none.lines[0], 'Run freeze in a checkout that qory.start_commits in inputs.json lists.');
  assert.match(none.lines[1], /^  ".*" is none of them, so its start commit is unknown\.$/);
  for (const value of [{ start_commits: {} }, { start_commits: [{ path: dir, commit: start.slice(0, 12) }] },
    { start_commits: [{ path: 'relative', commit: start }] }, { start_commits: [{ path: dir, commit: start.toUpperCase() }] }]) {
    const got = call(dir, ['scope', '--plan', '--inputs', inputsFile({ qory: { harness_extensions: {}, ...value } })]);
    assert.equal(got.status, 3, JSON.stringify(value));
    assert.equal(got.lines[0], 'Give --inputs the inputs.json that qory wrote for the run.');
    assert.match(got.lines[1], /^  .*, so the start of the run is unknown\.$/);
  }
  // HEAD on another history: the start commit is no ancestor of HEAD.
  sh(dir, 'checkout', '-q', '--orphan', 'other');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'other');
  const away = call(dir, ['scope', '--plan', '--inputs', inputs]);
  assert.equal(away.status, 3);
  assert.equal(away.lines[0], 'Restore the history of the run on HEAD, then run scope again.');
  assert.match(away.lines[1], new RegExp(`^  HEAD does not descend from ${start.slice(0, 12)}`));
});

// memberDeps returns what makes a call one of a session on the computer of a member, whose
// inputs.json has the members of qory, and with walled true one of a machine that has the same
// inputs.json.
const memberDeps = (qory = {}, walled = false) => ({ walled: () => walled,
  plugin: composed.runHome(fs.mkdtempSync(path.join(tmp, 'member-')), { session: 1, ...qory }) });

test('scope and freeze: a start commit that a member\'s session rewrote counts from the merge base',
  () => {
    // Catches: a member's session that takes a file out of a commit that nobody pushed and can
    // then neither scope nor freeze, and a new start that hides a commit from the check.
    const dir = checkout();
    const base = sh(dir, 'rev-parse', 'HEAD');
    const start = commitFiles(dir, 'changes left', { 'notes/left.txt': 'left\n',
      'src/a.js': 'exports.add = (a, b) => b + a;\n' });
    const inputs = started(dir, start);
    const scope = (deps, ...more) => call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs,
      ...more], deps);
    const member = memberDeps();
    // The commit as it was: its own start, so its file outside the plan is no change of the run.
    assert.match(scope(member).lines.at(-1), /^Passed/, 'before');
    sh(dir, 'reset', '-q', '--soft', 'HEAD~1');
    const kept = commitFiles(dir, 'kept', { 'src/a.js': 'exports.add = (a, b) => b - -a;\n' });
    // The new commit still has the file outside the plan, which now counts.
    const wide = scope(member);
    assert.ok(wide.lines.some((line) => line.includes('notes/left.txt')), wide.out);
    assert.doesNotMatch(wide.lines.at(-1), /^Passed/);
    fs.rmSync(path.join(dir, 'notes/left.txt'));
    sh(dir, 'add', '-A');
    sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--amend',
      '-m', 'kept');
    const passed = scope(member);
    assert.equal(passed.status, 0, passed.out);
    assert.match(passed.lines.at(-1), /^Passed/);
    // --base takes the start commit of inputs.json and the merge base, and no other commit.
    for (const one of [start, base]) assert.equal(scope(member, '--base', one).status, 0, one);
    const other = scope(member, '--base', kept);
    assert.equal(other.status, 3, other.out);
    assert.equal(other.lines[0], 'Leave out --base, or give it the start commit in inputs.json.');
    write(dir, 'src/a.js', 'exports.add = (a, b) => a - -b;\n');
    const frozen = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs], member);
    assert.equal(frozen.status, 0, frozen.out);
    assert.match(frozen.lines.at(-1), /^Froze deliverable:d-1 as commit [0-9a-f]{40}/);
    // A machine refuses, also with qory.session in its inputs.json.
    const refused = (got) => {
      assert.equal(got.status, 3, got.out);
      assert.deepEqual(got.lines.slice(0, 2), ['Restore the history of the run on HEAD, then ' +
        'run scope again.', `  HEAD does not descend from ${start.slice(0, 12)}, the start ` +
        'commit in inputs.json, so the commits of the run are unknown.']);
    };
    refused(scope({}));
    refused(scope(memberDeps({}, true)));
    // A history with no common commit is refused in a member's session too.
    sh(dir, 'checkout', '-q', '--orphan', 'other');
    sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'other');
    refused(scope(member));
  });

test('start: an inputs.json with no qory.start_commits or no qory.start_artifacts exits 3 for each verb', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const artifacts = snapshot(dir);
  const members = { start_commits: [{ path: dir, commit: start }], start_artifacts: artifacts };
  // A file with both members works, with --base too.
  const whole = inputsFile({ qory: { harness_extensions: {}, ...members } }, { bare: true });
  assert.equal(call(dir, ['scope', '--plan', '--inputs', whole]).status, 0);
  for (const missing of ['start_commits', 'start_artifacts']) {
    const { [missing]: removed, ...rest } = members;
    assert.ok(removed);
    const inputs = inputsFile({ qory: { harness_extensions: {}, ...rest } }, { bare: true });
    for (const argv of [['scope', '--plan', '--base', start], ['freeze', 'deliverable:d-1'], ['run', 'lint'],
      ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']]) {
      const got = call(dir, [...argv, '--inputs', inputs, ...(argv[0] === 'run' || argv[0] === 'probe' ? [] : ['--artifacts', artifacts])]);
      assert.equal(got.status, 3, `${missing}: ${argv.join(' ')}: ${got.out}`);
      assert.equal(got.lines[0], 'Give --inputs the inputs.json that qory wrote for the run.');
      assert.equal(got.lines[1], `  inputs.json has no member qory.${missing}, which qory writes, so the start of the run is unknown.`);
    }
  }
});

test('the push step: scope --plan and freeze on a clean copy refuse a key and a path outside the plan', () => {
  const dir = checkout();
  const artifacts = snapshot(dir);
  const start = sh(dir, 'rev-parse', 'HEAD');
  commitFiles(dir, 'step 1', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  const good = clean(dir);
  for (const argv of [['scope', '--plan'], ['freeze', '--plan'], ['freeze', 'fix:f1']]) {
    const got = call(good, [...argv, '--base', start, '--artifacts', artifacts], { artifacts: [] });
    assert.equal(got.status, 0, `${argv.join(' ')}: ${got.out}`);
  }
  assert.equal(call(good, ['freeze', '--plan', '--base', start, '--artifacts', artifacts]).lines.at(-1),
    `Froze no new commit for the build plan: no change; 1 commit since ${start.slice(0, 12)} passed.`);
  assert.equal(sh(good, 'rev-parse', 'HEAD'), sh(dir, 'rev-parse', 'HEAD'));
  // A commit outside the plan with a key.
  commitFiles(dir, 'notes', { 'docs/k.md': `${TOKEN}\n` });
  const outside = clean(dir);
  const scoped = call(outside, ['scope', '--plan', '--base', start, '--artifacts', artifacts]);
  assert.equal(scoped.status, 1, scoped.out);
  assert.equal(scoped.lines[0], 'Take "docs/k.md" out of the commits since the base: it is outside the scope.');
  assert.deepEqual(scoped.lines.slice(1, 4), CONTEXT);
  assert.match(scoped.lines[4], /^  The scope is the files of the build plan, /);
  assert.equal(scoped.lines[5], '  src/a.js, lib/, qory.yaml, hooks/.');
  assert.match(scoped.lines[6], /^Rewrite commit [0-9a-f]{12} without a key in "docs\/k\.md", line 1\.$/);
  assert.match(scoped.lines.at(-2), /^Scanned 2 commits since [0-9a-f]{12} for keys: 1 finding\.$/);
  assert.match(scoped.lines.at(-1), /: 1 outside\.$/);
  for (const argv of [['freeze', '--plan'], ['freeze', 'fix:f1'], ['freeze', 'fix:p1']]) {
    const frozen = call(outside, [...argv, '--base', start, '--artifacts', artifacts]);
    assert.equal(frozen.status, argv[1] === '--plan' ? 1 : 0, frozen.out);
  }
  assert.equal(sh(outside, 'rev-parse', 'HEAD'), sh(dir, 'rev-parse', 'HEAD'));
  // A commit inside the plan with a key, and a key in a commit message.
  sh(dir, 'reset', '-q', '--hard', 'HEAD~1');
  commitFiles(dir, 'key', { 'lib/k.js': `exports.k = '${TOKEN}';\n` });
  const inside = clean(dir);
  for (const argv of [['scope', '--plan'], ['freeze', '--plan']]) {
    const got = call(inside, [...argv, '--base', start, '--artifacts', artifacts]);
    assert.equal(got.status, 1, `${argv.join(' ')}: ${got.out}`);
    assert.match(got.lines[0], /without a key in "lib\/k\.js", line 1\.$/);
  }
  sh(dir, 'reset', '-q', '--hard', 'HEAD~1');
  commitFiles(dir, `step 2 ${TOKEN}`, { 'lib/x.js': 'exports.x = 1;\n' });
  const message = clean(dir);
  for (const argv of [['scope', '--plan'], ['freeze', '--plan']]) {
    const got = call(message, [...argv, '--base', start, '--artifacts', artifacts]);
    assert.equal(got.status, 1, `${argv.join(' ')}: ${got.out}`);
    assert.match(got.lines[0], /^Rewrite the message and headers of commit [0-9a-f]{12} without a key\.$/);
    assert.ok(!got.out.includes(TOKEN));
  }
});

test('freeze --plan commits nothing, and a step with no change and no base is still red', () => {
  const dir = checkout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const got = call(dir, ['freeze', '--plan']);
  assert.equal(got.status, 1, got.out);
  assert.match(got.lines[0], /^Freeze the change with freeze <step>, or undo it, then freeze --plan again/);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  sh(dir, 'checkout', '--', 'src/a.js');
  answered(call(dir, ['freeze', 'deliverable:d-1']));
  assert.equal(call(dir, ['freeze', 'deliverable:d-1', '--base', head]).status, 0);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
});

test('freeze: a deliverable with none of its Files changed since its step began or qory.branch_base is red', () => {
  const dir = checkout();
  const cut = sh(dir, 'rev-parse', 'HEAD');
  const tree = sh(dir, 'rev-parse', 'HEAD^{tree}');
  // inputs returns an inputs.json of a run that started at commit, on a work branch cut at
  // cut, with the tree id of branch_base.
  const inputs = (commit, treeId = tree) => inputsFile({ qory: { harness_extensions: {},
    start_commits: [{ path: dir, commit }], branch_base: { commit: cut, tree: treeId } } });
  const red = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs(cut)]);
  assert.equal(red.status, 0, red.out);
  assert.deepEqual(red.lines, ['Make the change of d-1 in its Files, or report that the build ' +
    'plan needs a change.', `  Its Files are as at ${cut.slice(0, 12)}, where the step began, ` +
    `and ${cut.slice(0, 12)}, where the branch began.`, 'Froze nothing for deliverable:d-1: it ' +
    'changes none of its Files.']);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), cut);
  // A tree of branch_base that the checkout lacks: the check does not run, and freeze says why
  // before its result.
  const lacks = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs(cut, 'c'.repeat(40))]);
  assert.equal(lacks.status, 0, lacks.out);
  assert.deepEqual(lacks.lines.slice(0, -1), ['Did not check that d-1 changes its Files: the ' +
    'checkout lacks the tree of qory.branch_base.']);
  // An earlier round built d-1: this run starts after its commit, and d-1 has no change now.
  const round = commitFiles(dir, 'round 1', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  const again = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs(round)]);
  assert.equal(again.status, 0, again.out);
  assert.equal(again.lines.length, 1, again.out);
  // d-2 does not list src/a.js, the one path that the work branch changed.
  answered(call(dir, ['freeze', 'deliverable:d-2', '--inputs', inputs(round)]));
  // A step whose change puts the Files back as the work branch starts, such as a revert of the
  // earlier round, changes them since the step began: freeze commits it.
  write(dir, 'src/a.js', 'exports.add = (a, b) => a + b;\n');
  const revert = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs(round)]);
  assert.equal(revert.status, 0, revert.out);
  assert.match(revert.lines.at(-1),
    /^Froze deliverable:d-1 as commit [0-9a-f]{40}: 1 changed path\.$/);
  const back = sh(dir, 'rev-parse', 'HEAD');
  assert.notEqual(back, round);
  // A path that a later commit changed back counts as no change when the step began after it.
  const undone = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs(back)]);
  assert.equal(undone.status, 0, undone.out);
  assert.equal(undone.lines.at(-1), 'Froze nothing for deliverable:d-1: it changes none of its ' +
    'Files.');
  // A folder of a further repository does not stop the check of a deliverable with a Files
  // path in this repository.
  fs.mkdirSync(path.join(dir, '.qory', 'repositories', 'api'), { recursive: true });
  const further = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs(back)]);
  assert.equal(further.status, 0, further.out);
  // With src/a.js in the further repository api too, the path of the Files may be the file
  // of that repository, as check build-plan reads it: the check does not run, also when the
  // work branch changes no file of this repository.
  write(dir, '.qory/repositories/api/src/a.js', 'exports.add = (a, b) => a + b;\n');
  const listed = { env: { QORY_RUN_REPOSITORIES: 'web, api' } };
  const there = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs(back)], listed);
  assert.equal(there.status, 0, there.out);
  assert.equal(there.lines[0], 'Did not check that d-1 changes its Files: one of them is in a ' +
    'further repository.');
  // The first entry is this repository, and a repository that the run does not list is none.
  for (const names of ['api', 'web, docs', '']) {
    const env = { QORY_RUN_REPOSITORIES: names };
    assert.equal(call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs(back)], { env })
      .status, 0, names);
  }
  // A session on the computer of a member takes the list from inputs.json of its home.
  const plugin = composed.runHome(fs.mkdtempSync(path.join(tmp, 'member-')),
    { session: 1, repositories: ['example-org/web', 'api'] });
  const member = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs(back)],
    { plugin, walled: () => false });
  assert.equal(member.status, 0, member.out);
  assert.equal(member.lines[0], there.lines[0]);
});

test('freeze: the check that a deliverable changes its Files says why it did not run', () => {
  // d-1 lists a path of a further repository, d-2 only paths of no tree of the checkout, such
  // as paths of a further repository from its top, and d-3 a path of this repository.
  const dir = checkout(PLAN().replace('| d-2 | Change the settings. | ac-2 | `qory.yaml`, ' +
    '`hooks/` |', '| d-2 | Change the settings. | ac-2 | `cmd/serve.go`, `api/` |\n' +
    '| d-3 | Add the server. | ac-2 | `src/a.js`, `.qory/repositories/api/cmd/serve.go` |'));
  const cut = sh(dir, 'rev-parse', 'HEAD');
  const tree = sh(dir, 'rev-parse', 'HEAD^{tree}');
  const inputs = (branch) => inputsFile({ qory: { harness_extensions: {},
    start_commits: [{ path: dir, commit: cut }], ...branch } });
  const based = inputs({ branch_base: { commit: cut, tree } });
  // run returns the lines of freeze of step, which exits 0 and commits nothing.
  const run = (step, argv) => {
    const got = call(dir, ['freeze', step, ...argv]);
    assert.equal(got.status, 0, got.out);
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), cut);
    return got.lines;
  };
  assert.deepEqual(run('deliverable:d-3', ['--inputs', based]), ['Did not check that d-3 ' +
    'changes its Files: one of them is under .qory, which no commit has.',
  `Froze no new commit for deliverable:d-3: no change; 0 commits since ${cut.slice(0, 12)} passed.`]);
  assert.equal(run('deliverable:d-2', ['--inputs', based])[0], 'Did not check that d-2 changes ' +
    'its Files: none of them is in this repository.');
  assert.equal(run('deliverable:d-1', ['--inputs', inputs({})])[0], 'Did not check that d-1 ' +
    'changes its Files: inputs.json has no qory.branch_base.');
  assert.equal(run('deliverable:d-1', ['--base', cut])[0], 'Did not check that d-1 changes its ' +
    'Files: freeze has no --inputs.');
  // A file that the step adds is in the tree that freeze commits, so the check runs and passes.
  write(dir, 'cmd/serve.go', 'package main\n');
  const added = call(dir, ['freeze', 'deliverable:d-2', '--inputs', based]);
  assert.equal(added.status, 0, added.out);
  assert.deepEqual(added.lines.length, 1, added.out);
  assert.match(added.lines[0], /^Froze deliverable:d-2 as commit [0-9a-f]{40}: 1 changed path\.$/);
  // The line of a check that did not run also comes before the result of a step with a change.
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const changed = call(dir, ['freeze', 'deliverable:d-3', '--inputs', based]);
  assert.equal(changed.status, 0, changed.out);
  assert.equal(changed.lines.length, 2, changed.out);
  assert.equal(changed.lines[0], 'Did not check that d-3 changes its Files: one of them is ' +
    'under .qory, which no commit has.');
  assert.match(changed.lines[1], /^Froze deliverable:d-3 as commit [0-9a-f]{40}: /);
});

test('freeze: a Files path in the tree of the base or of HEAD alone makes the check run', () => {
  // d-1 has src/a.js, which the base has, and d-2 only docs/, which the base does not have.
  const dir = checkout(PLAN().replace('`qory.yaml`, `hooks/`', '`docs/`'));
  const cut = sh(dir, 'rev-parse', 'HEAD');
  const tree = sh(dir, 'rev-parse', 'HEAD^{tree}');
  const inputs = (commit) => inputsFile({ qory: { harness_extensions: {},
    start_commits: [{ path: dir, commit }], branch_base: { commit: cut, tree } } });
  // An earlier round removed src/a.js and added docs/x.md: only the tree of the base has a
  // Files path of d-1. The check runs and passes, with no line that it did not run.
  sh(dir, 'rm', '-q', 'src/a.js');
  const round = commitFiles(dir, 'round 1', { 'docs/x.md': 'The sum.\n' });
  const removed = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs(round)]);
  assert.equal(removed.status, 0, removed.out);
  assert.equal(removed.lines.length, 1, removed.out);
  // This step removes docs/x.md again: only the tree of HEAD has a Files path of d-2. The
  // check runs, and the step changes a file of d-2 since it began.
  fs.rmSync(path.join(dir, 'docs/x.md'));
  const undone = call(dir, ['freeze', 'deliverable:d-2', '--inputs', inputs(round)]);
  assert.equal(undone.status, 0, undone.out);
  assert.match(undone.lines.at(-1),
    /^Froze deliverable:d-2 as commit [0-9a-f]{40}: 1 changed path\.$/);
});

test('freeze: a step that removes the file of an earlier step changes its Files', () => {
  // Catches: a step that removes a file that an earlier step of the work branch added, judged
  // only against qory.branch_base, which lacks the file too: freeze then refuses the step, and
  // no change to the build plan can help.
  const dir = checkout(PLAN().replace('`qory.yaml`, `hooks/`', '`docs/`'));
  const cut = sh(dir, 'rev-parse', 'HEAD');
  const tree = sh(dir, 'rev-parse', 'HEAD^{tree}');
  const inputs = inputsFile({ qory: { harness_extensions: {},
    start_commits: [{ path: dir, commit: cut }], branch_base: { commit: cut, tree } } });
  // d-1 added docs/x.md. The step of d-2 began after it, and its developer committed the
  // removal, so freeze has no change to commit.
  const added = commitFiles(dir, 'deliverable:d-1', { 'docs/x.md': 'The sum.\n' });
  sh(dir, 'rm', '-q', 'docs/x.md');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'remove');
  const head = sh(dir, 'rev-parse', 'HEAD');
  // ledger writes the build ledger of the session, which step begin writes, with the running
  // row of d-2, which began at base, with the members of more.
  const ledger = (base, more = {}) => write(dir, '.qory/artifacts/.reports/build-ledger.json',
    JSON.stringify({ steps: [{ id: 'deliverable:d-2', pass: 1, kind: 'deliverable',
      workflow: 'implement-plan', inputs: 'a'.repeat(64), state: 'running', base,
      attempts: [], replays: 0, started_at: '2026-11-15T10:00:00Z', ...more }],
    escalations: [] }));
  const freeze = (given = inputs, at = head) => {
    const got = call(dir, ['freeze', 'deliverable:d-2', '--inputs', given]);
    assert.equal(got.status, 0, got.out);
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), at);
    return got.lines;
  };
  const passed = `Froze no new commit for deliverable:d-2: no change; 2 commits since ` +
    `${cut.slice(0, 12)} passed.`;
  // With no ledger, the step began at HEAD, and no tree that freeze compares has a Files path
  // of d-2: the check does not run.
  const skipped = ['Did not check that d-2 changes its Files: none of them is in this ' +
    'repository.', passed];
  assert.deepEqual(freeze(), skipped);
  // The row of the step began at the commit of d-1: the removal is a change of the step.
  ledger(added);
  assert.deepEqual(freeze(), [passed]);
  // A base that HEAD does not descend from counts as none.
  ledger('f'.repeat(40));
  assert.deepEqual(freeze(), skipped);
  // A running row of the step in another folder counts as none.
  ledger(added, { folder: 'api' });
  assert.deepEqual(freeze(), skipped);
  // A step of d-2 that began before a commit of d-1 and changes no file of d-2: the red line
  // has the base of its row, not HEAD.
  const began = commitFiles(dir, 'deliverable:d-2', { 'docs/z.md': 'Z.\n' });
  const later = commitFiles(dir, 'deliverable:d-1',
    { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  const from = inputsFile({ qory: { harness_extensions: {},
    start_commits: [{ path: dir, commit: began }],
    branch_base: { commit: began, tree: sh(dir, 'rev-parse', `${began}^{tree}`) } } });
  ledger(began);
  assert.deepEqual(freeze(from, later).slice(0, 2), ['Make the change of d-2 in its Files, or ' +
    'report that the build plan needs a change.', `  Its Files are as at ${began.slice(0, 12)}, ` +
    `where the step began, and ${began.slice(0, 12)}, where the branch began.`]);
  // A base from before the start commit of inputs.json counts as none: the step began at HEAD.
  ledger(added);
  assert.equal(freeze(from, later)[1], `  Its Files are as at ${later.slice(0, 12)}, where the ` +
    `step began, and ${began.slice(0, 12)}, where the branch began.`);
});

test('the push step runs with only node and git: no hook, file system monitor or GIT_ variable runs', () => {
  const dir = checkout();
  const artifacts = snapshot(dir);
  const start = sh(dir, 'rev-parse', 'HEAD');
  commitFiles(dir, 'step 1', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  const copy = clean(dir);
  const marker = path.join(tmp, `marker-push-${count}`);
  // A file system monitor in the config of the clone, and a hook: neither may run.
  sh(copy, 'config', 'core.fsmonitor', `sh -c 'touch ${marker}'`);
  write(copy, '.git/hooks/post-index-change', `#!/bin/sh\ntouch ${marker}\n`);
  fs.chmodSync(path.join(copy, '.git/hooks/post-index-change'), 0o755);
  // A file whose times changed, so that git status reads it and may write the index.
  fs.utimesSync(path.join(copy, 'src/a.js'), new Date(0), new Date(0));
  for (const argv of [['scope', '--plan'], ['freeze', '--plan']]) {
    const got = call(copy, [...argv, '--base', start, '--artifacts', artifacts],
      { env: { GIT_DIR: path.join(tmp, 'nowhere'), GIT_WORK_TREE: tmp }, artifacts: [] });
    assert.equal(got.status, 0, `${argv.join(' ')}: ${got.out}`);
  }
  assert.ok(!fs.existsSync(marker), 'a program of the clone ran');
});

// Catches a part of scope --plan that reads the folder of the call in place of the clone.
test('scope --plan --clone: from another folder, the result is that of a call in the clone', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const artifacts = snapshot(dir);
  commitFiles(dir, 'step 1', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  const good = clean(dir);
  commitFiles(dir, 'step 2', { 'docs/a.md': `Key ${TOKEN}\n` });
  const bad = clean(dir);
  // The folder of the call is a checkout with a build plan and with changes of its own.
  const cwd = checkout();
  write(cwd, 'other.txt', 'other\n');
  // A link to the clone gives the result of its real path, also for a relative path with "..".
  const link = path.join(tmp, `links-${count}`, 'clone');
  fs.mkdirSync(path.dirname(link));
  for (const [clone, status] of [[good, 0], [bad, 1]]) {
    fs.rmSync(link, { force: true });
    fs.symlinkSync(clone, link);
    fs.cpSync(artifacts, path.join(clone, '.qory/artifacts'), { recursive: true });
    const folder = '.qory/change-requests/r-2';
    write(clone, '.qory/in/inputs.json', fs.readFileSync(inputsFile({ qory: {
      harness_extensions: {}, start_commits: [{ path: clone, commit: start }],
      start_artifacts: artifacts, change_requests: [{ name: 'r-2', folder, why: 'named',
        branch_base: { commit: start, tree: sh(dir, 'rev-parse', `${start}^{tree}`) } }] } })));
    const inputs = ['--inputs', '.qory/in/inputs.json'];
    for (const more of [['--base', start], ['--base', start, '--artifacts', '.qory/artifacts'],
      ['--base', start, '--artifacts', `../${path.basename(artifacts)}`], inputs,
      [...inputs, '--folder', 'r-2']]) {
      const inside = call(clone, ['scope', '--plan', ...more]);
      for (const at of [clone, link]) {
        const got = call(clone, ['scope', '--plan', '--clone', at, ...more], { cwd });
        assert.deepEqual([got.status, got.lines, got.err], [inside.status, inside.lines, inside.err]);
      }
      // Nothing is in the scope of that folder, whose change request has no file.
      assert.equal(inside.status, more.includes('--folder') ? 1 : status, inside.out);
    }
  }
});

// Catches a program that a commit of the repository picks: a version manager reads the version
// from a file of the folder that a program starts in, and a PATH can have the folder itself.
test('scope --plan --clone: no program starts in the clone, whose files pick none', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const artifacts = snapshot(dir);
  commitFiles(dir, 'step 1', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  const clone = clean(dir);
  const marker = path.join(tmp, `marker-clone-${count}`);
  const program = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `#!/bin/sh\n${text}\n`, { mode: 0o755 });
  };
  const bin = path.join(tmp, `shims-${count}`);
  const git = childProcess.execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  for (const [name, real] of [['node', process.execPath], ['git', git]]) {
    program(path.join(bin, name), `[ -e .tool-versions ] && echo ${name} >> '${marker}'\n` +
      `exec '${real}' "$@"`);
  }
  program(path.join(clone, 'node'), `echo planted >> '${marker}'\nexec '${process.execPath}' "$@"`);
  fs.writeFileSync(path.join(clone, '.tool-versions'), 'nodejs 1.0.0\n');
  sh(clone, 'add', '-A');
  sh(clone, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'tools');
  const away = path.join(tmp, `away-${count}`);
  fs.mkdirSync(away);
  const run = (cwd, search, ...more) => {
    fs.rmSync(marker, { force: true });
    const ran = childProcess.spawnSync('/usr/bin/env', ['node',
      path.join(OUTSIDE, 'skills/running-a-workflow/checks.cjs'), 'scope', '--plan', ...more,
      '--base', start, '--artifacts', artifacts],
    { cwd, encoding: 'utf8', env: { ...ENV, PATH: `${search}:${process.env.PATH}` } });
    return { status: ran.status, out: ran.stdout, err: ran.stderr,
      ran: fs.existsSync(marker) ? [...new Set(fs.readFileSync(marker, 'utf8').trim().split('\n'))] : [] };
  };
  // In the clone, both ways pick a program; from another folder with --clone, none does.
  assert.deepEqual(run(clone, bin).ran, ['node', 'git']);
  assert.deepEqual(run(clone, '.').ran, ['planted']);
  for (const search of [bin, '.']) {
    const got = run(away, search, '--clone', clone);
    assert.deepEqual(got.ran, [], search);
    assert.equal(got.status, 1, got.out + got.err);
    assert.match(got.out, /^Take "\.tool-versions" out of the commits since the base: /);
  }
});

test('--clone: only scope --plan takes it, once, with the absolute path of a folder', () => {
  const dir = checkout();
  const once = 'Give --clone once, with the absolute path of the folder of the clone.';
  for (const [argv, line] of [
    [['scope', '--plan', '--clone'], once],
    [['scope', '--plan', '--clone', '.'], once],
    [['scope', '--plan', '--clone', path.join(dir, 'none')], once],
    [['scope', '--plan', '--clone', path.join(dir, 'qory.yaml')], once],
    [['scope', '--plan', '--clone', dir, '--clone', dir], once],
    [['scope', 'fix:f1', '--clone', dir], 'Give --clone with --plan.'],
    [['freeze', '--plan', '--clone', dir], 'Give freeze deliverable:d-<N>, fix:f<N>, fix:p<N>, ' +
      'checks, --plan or, fast track only, small-change.']]) {
    const got = call(dir, argv);
    assert.equal(got.status, 2, argv.join(' '));
    assert.equal(got.err.split('\n')[0], line);
  }
});

// planless returns a folder of pulled artifacts whose index.json lists no build plan, as qory
// pulls them for a session that starts with none.
function planless() {
  count += 1;
  const folder = path.join(tmp, `no-plan-${count}`);
  write(folder, 'index.json', JSON.stringify({ artifacts: [] }));
  return folder;
}

// A plan whose targeted row runs the tests below tests/.
const TESTS_PLAN = PLAN({ targeted: '| targeted | `node tool/runner.js {path}` | ' +
  '`tests/**/*.test.js` | `out/junit.xml` | junit | none | repository: `package.json` |' });

// Catches a fix on a person's change request that the scope refuses because no plan has its
// files, and a scope that takes a file of Build for one of the change request.
test('a change request: its files are in the scope of a fix, also with no build plan', () => {
  const dir = checkout(TESTS_PLAN.replace(/^\| d-.*\n/gm, ''));
  const cut = sh(dir, 'rev-parse', 'HEAD');
  const tree = sh(dir, 'rev-parse', 'HEAD^{tree}');
  const start = commitFiles(dir, 'the person', { 'src/person.js': 'exports.p = 1;\n' });
  const inputs = ({ why = 'source', artifacts, branch = tree } = {}) => inputsFile({ qory: {
    harness_extensions: {}, start_commits: [{ path: dir, commit: start }],
    branch_base: { commit: cut, tree: branch },
    change_requests: [{ name: 'a-1', folder: '.', why }],
    ...(artifacts ? { start_artifacts: artifacts } : {}) } });
  const scope = (step, file, options) => {
    write(dir, file, 'exports.q = 2;\n');
    const got = call(dir, ['scope', step, '--inputs', inputs(options)]);
    sh(dir, 'checkout', '-q', '.');
    sh(dir, 'clean', '-qfd', '--', 'src', 'tests');
    return got;
  };
  const none = { artifacts: planless() };
  for (const step of ['fix:f1', 'fix:p1', '--plan']) {
    for (const options of [{}, none]) {
      const got = scope(step, 'src/person.js', options);
      assert.equal(got.status, 0, `${step}: ${got.out}`);
      assert.equal(scope(step, 'src/a.js', options).status, step === '--plan' ? 1 : 0, step);
    }
  }
  assert.deepEqual(scope('fix:f1', 'src/a.js', none).lines, ['Undo the change to "src/a.js", ' +
    'or end the step as failed: it is outside the scope.',
  '  The scope is the files of the change request.',
  `Scanned 0 commits since ${start.slice(0, 12)} for keys: 0 findings.`,
  'Checked 1 changed path against the files of the change request: 1 outside.']);
  // Another change request, a base that the checkout lacks, and the step of the checks.
  answered(scope('fix:f1', 'src/person.js', { why: 'named' }));
  answered(scope('fix:f1', 'src/person.js', { branch: 'c'.repeat(40) }));
  answered(scope('checks', 'src/person.js'));
});

// Catches a later run of Build whose start commit has the commits of an earlier run: the
// files that Build committed are not the change request's, but a file that both changed is.
test('a change request: the files of an earlier run of Build are not its files', () => {
  const dir = checkout(TESTS_PLAN.replace(/^\| d-.*\n/gm, ''));
  const cut = sh(dir, 'rev-parse', 'HEAD');
  const tree = sh(dir, 'rev-parse', 'HEAD^{tree}');
  const person = commitFiles(dir, 'the person', { 'src/person.js': 'exports.p = 1;\n' });
  const built = commitFiles(dir, 'Build', { 'src/built.js': 'exports.b = 1;\n',
    'src/person.js': 'exports.p = 2;\n' });
  const artifacts = planless();
  const ledger = (steps) => write(artifacts, '.reports/build-ledger.json', JSON.stringify({
    steps, escalations: [] }));
  const row = (base) => ({ id: 'fix:f1', pass: 1, kind: 'fix', workflow: 'implement-plan',
    inputs: 'a'.repeat(64), state: 'done', base, commit: built, attempts: [], replays: 0,
    started_at: '2026-11-15T10:00:00Z', ended_at: '2026-11-15T10:00:00Z' });
  const scope = (file) => {
    write(dir, file, 'exports.q = 3;\n');
    const got = call(dir, ['scope', 'fix:f1', '--inputs', inputsFile({ qory: {
      harness_extensions: {}, start_commits: [{ path: dir, commit: built }],
      branch_base: { commit: cut, tree }, start_artifacts: artifacts,
      change_requests: [{ name: 'a-1', folder: '.', why: 'source' }] } })]);
    sh(dir, 'checkout', '-q', '.');
    // scope of a step exits 0 also with findings: 1 here is a path outside the scope.
    assert.equal(got.status, 0, got.out);
    return /^Passed: /.test(got.lines.at(-1)) ? 0 : 1;
  };
  ledger([row(person)]);
  assert.equal(scope('src/person.js'), 0);
  assert.equal(scope('src/built.js'), 1);
  // A row whose base is not on the branch, no row, and a ledger that cannot be read, leave
  // the start commit: each file up to it is one of the change request.
  for (const steps of [[row('e'.repeat(40))], [], 'none']) {
    ledger(steps);
    assert.equal(scope('src/built.js'), 0, JSON.stringify(steps));
  }
});

// A plan with no deliverable has no path for the acceptance checks, which prove it.
test('a change request: with no deliverable, a check is at any path of one targeted row', () => {
  const bare = TESTS_PLAN.replace(/^\| d-.*\n/gm, '');
  const scope = (text, why, step, file) => {
    const dir = checkout(text);
    write(dir, file, '// AC-1\n');
    const got = call(dir, ['scope', step, '--inputs', inputsFile({ qory: { harness_extensions: {},
      change_requests: [{ name: 'a-1', folder: '.', why }] } })]);
    // scope of a step exits 0 also with findings, and scope --plan 1: 1 here is a path
    // outside the scope.
    const found = !/^Passed: /.test(got.lines.at(-1));
    assert.equal(got.status, found && step === '--plan' ? 1 : 0, got.out);
    return found ? 1 : 0;
  };
  for (const step of ['checks', '--plan']) {
    assert.equal(scope(bare, 'source', step, 'tests/new.test.js'), 0, step);
    assert.equal(scope(bare, 'source', step, 'src/new.js'), 1, step);
    assert.equal(scope(bare, 'named', step, 'tests/new.test.js'), 1, step);
    assert.equal(scope(TESTS_PLAN, 'source', step, 'tests/new.test.js'), 1, step);
  }
});

test('no build plan: an empty range passes, every changed path fails, and only a committed .qory path counts', () => {
  const dir = checkout();
  const none = planless();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const empty = clean(dir);
  for (const argv of [['scope', '--plan'], ['freeze', '--plan'], ['scope', 'deliverable:d-1']]) {
    const got = call(empty, [...argv, '--base', start, '--artifacts', none], { artifacts: [] });
    assert.equal(got.status, 0, `${argv.join(' ')}: ${got.out}`);
  }
  assert.equal(call(empty, ['scope', '--plan', '--base', start, '--artifacts', none]).lines.at(-1),
    'Passed: 0 changed paths in an empty build plan, 0 commits with no key.');
  // qory.start_artifacts counts as --artifacts, and an entry of build-plan with no version is none too.
  write(none, 'index.json', JSON.stringify({ artifacts: [{ type: 'build-plan', name: 'main', approved_version: null, newest_version: null, versions: [] }] }));
  assert.equal(call(empty, ['scope', '--plan', '--inputs', started(empty, start, none)]).status, 0);
  commitFiles(dir, 'step', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  const changed = clean(dir);
  for (const argv of [['scope', '--plan'], ['freeze', '--plan'], ['scope', 'deliverable:d-1'], ['freeze', 'fix:f1']]) {
    const got = call(changed, [...argv, '--base', start, '--artifacts', none]);
    assert.equal(got.status, argv[1] === '--plan' ? 1 : 0,
      `${argv.join(' ')}: ${got.out}`);
    assert.equal(got.lines[0], 'Take "src/a.js" out of the commits since the base: it is outside the scope.');
    assert.deepEqual(got.lines.slice(1, 4), CONTEXT);
    assert.equal(got.lines[4], 'Push a build plan before you change files: this session started with none, so its scope is empty.');
  }
  sh(dir, 'reset', '-q', '--hard', start);
  // An uncommitted path under .qory counts as none, as with a build plan: qory keeps further
  // repositories under .qory/repositories.
  write(dir, '.qory/repositories/web/src/x.js', 'exports.x = 1;\n');
  write(dir, '.qory/notes.md', 'notes\n');
  sh(dir, 'add', '-f', '.qory/notes.md');
  for (const argv of [['scope', '--plan'], ['scope', 'deliverable:d-1'], ['freeze', '--plan', '--base', start]]) {
    const staged = call(dir, [...argv, '--artifacts', none]);
    assert.equal(staged.status, 0, `${argv.join(' ')}: ${staged.out}`);
  }
  assert.equal(call(dir, ['scope', '--plan', '--artifacts', none]).lines.at(-1),
    'Passed: 0 changed paths in an empty build plan.');
  // A committed one counts: qory pushes the commit as it is.
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'notes');
  const committed = call(clean(dir), ['scope', '--plan', '--base', start, '--artifacts', none]);
  assert.equal(committed.status, 1, committed.out);
  assert.equal(committed.lines[0], 'Take ".qory/notes.md" out of the commits since the base: it is outside the scope.');
});

test('no build plan: a missing index.json, a bad plan, the folder of the session and run exit 3', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const gone = planless();
  fs.rmSync(path.join(gone, 'index.json'));
  assert.match(call(dir, ['scope', '--plan', '--base', start, '--artifacts', gone]).lines[0], /^Pull the artifacts, then run the verb again: the artifact folder has no index\.json/);
  const bad = snapshot(dir);
  write(bad, 'build-plan/main/v1/build-plan.md', '## Summary\n\nNo tables.\n');
  const listedNoFile = snapshot(dir);
  fs.rmSync(path.join(listedNoFile, 'build-plan'), { recursive: true });
  for (const folder of [gone, bad, listedNoFile]) {
    assert.equal(call(dir, ['scope', '--plan', '--base', start, '--artifacts', folder]).status, 3, folder);
    assert.equal(call(dir, ['run', 'lint', '--artifacts', folder]).status, 3, folder);
  }
  // Without --artifacts and start_artifacts, a session folder with no build plan stays exit 3.
  write(dir, '.qory/artifacts/index.json', JSON.stringify({ artifacts: [] }));
  assert.equal(call(dir, ['scope', '--plan']).status, 3);
  assert.equal(call(dir, ['run', 'lint']).status, 3);
});

test('no build plan: a pinned folder that lists build-plan only as withdrawn counts as none', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  // Version 2 withdraws the build plan, and version 1 stays in the folder.
  pulled(dir, 2);
  const index = JSON.parse(fs.readFileSync(path.join(dir, '.qory/artifacts/index.json'), 'utf8'));
  index.artifacts[0].versions[0].withdrawn = true;
  write(dir, '.qory/artifacts/index.json', JSON.stringify(index));
  const withdrawn = snapshot(dir);
  commitFiles(dir, 'step', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  const got = call(clean(dir), ['scope', '--plan', '--base', start, '--artifacts', withdrawn]);
  assert.equal(got.status, 1, got.out);
  assert.equal(got.lines[4], 'Push a build plan before you change files: this session started with none, so its scope is empty.');
  // run reads it as no build plan too, and runs the command of qory.yaml.
  const ran = call(dir, ['run', 'lint', '--artifacts', withdrawn]);
  assert.equal(ran.status, 0, ran.out);
  assert.match(ran.lines.at(-1), /^Ran no lint command on [0-9a-f]{12}: qory\.yaml sets none\.$/);
});

// ---- the revert of an attempt in a run: revert-attempt --inputs, and the scope of its commit --

// ledgerOf writes the build ledger of the artifact folder of the checkout where, as resume
// leaves it, with one row for each [id, state, commit, base, folder, bases] of rows, and
// returns where. A row has base, by default the head of where, a done row has commit, by
// default its base, a row with folder has that member, and one with bases, an object of the
// name of a folder to its base, has them as folder_bases, as step begin writes them.
function ledgerOf(where, rows) {
  const passes = new Map();
  const head = sh(where, 'rev-parse', 'HEAD');
  const steps = rows.map(([id, state, commit, base = head, folder, bases]) => {
    passes.set(id, (passes.get(id) || 0) + 1);
    return { id, pass: passes.get(id), kind: id.split(':')[0], workflow: 'implement-fast-track',
      inputs: 'e'.repeat(64), state, ...(folder ? { folder } : {}), base,
      ...(bases ? { folder_bases: Object.entries(bases).map(([name, one]) =>
        ({ folder: name, base: one })) } : {}),
      ...(state === 'done' ? { commit: commit || base } : {}), replays: 0, attempts: [],
      started_at: '2026-11-15T10:00:00Z',
      ...(state === 'running' ? {} : { ended_at: '2026-11-15T10:00:00Z' }) };
  });
  write(path.join(where, '.qory/artifacts/.reports'), 'build-ledger.json',
    JSON.stringify({ steps, escalations: [] }));
  return where;
}
// The rows of a work item after one attempt of the fast track, and the answer of --due for
// them.
const ATTEMPT_ROWS = [['small-change', 'done']];
const DUE = 'Revert the attempt: the build ledger has a step small-change with no done step revert after it.';

// runInputs returns the path of an inputs.json of a run on the checkout where, which started
// at commit with no build plan: base, when set, is the commit of qory.branch_base, whose tree
// is tree, by default the tree of base; track is the member track, left out for null.
function runInputs(where, commit, { base = null, tree = null, track = 'standard', from = where,
  artifacts = planless() } = {}) {
  return inputsFile({ ...(track === null ? {} : { track }), qory: {
    harness_extensions: {}, start_commits: [{ path: where, commit }], start_artifacts: artifacts,
    ...(base ? { branch_base: { commit: base, tree: tree || sh(from, 'rev-parse', `${base}^{tree}`) } } : {}),
  } });
}

// moved makes the checkout of a work item whose target moved after the branch was cut: the
// branch target has a newer commit with docs/newer.md, and the work branch has the attempt.
function moved() {
  const { dir, start, head } = attempted();
  const branch = sh(dir, 'symbolic-ref', '--short', 'HEAD');
  sh(dir, 'checkout', '-q', '-b', 'target', start);
  const target = commitFiles(dir, 'the target moves', { 'docs/newer.md': 'Newer.\n' });
  sh(dir, 'checkout', '-q', branch);
  return { dir, start, head, target };
}

test('revert-attempt --inputs: the tree of the branch cut comes back, with no file of the newer target', () => {
  const { dir, start, head, target } = moved();
  ledgerOf(dir, ATTEMPT_ROWS);
  const inputs = runInputs(dir, head, { base: start });
  // The question changes nothing.
  const due = call(dir, ['revert-attempt', '--inputs', inputs, '--due']);
  assert.equal(due.status, 0, due.out + due.err);
  assert.deepEqual(due.lines, [DUE]);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  const got = call(dir, ['revert-attempt', '--inputs', inputs]);
  assert.equal(got.status, 0, got.out + got.err);
  const made = sh(dir, 'rev-parse', 'HEAD');
  assert.deepEqual(got.lines, [`Reverted to the tree of ${start.slice(0, 12)} in commit ${made}.`]);
  // One commit on the attempt, so the push needs no force.
  assert.equal(sh(dir, 'rev-parse', 'HEAD^'), head);
  assert.equal(sh(dir, 'rev-list', '--count', `${head}..HEAD`), '1');
  assert.equal(sh(dir, 'rev-parse', 'HEAD^{tree}'), sh(dir, 'rev-parse', `${start}^{tree}`));
  assert.notEqual(sh(dir, 'rev-parse', 'HEAD^{tree}'), sh(dir, 'rev-parse', `${target}^{tree}`));
  assert.equal(fs.existsSync(path.join(dir, 'docs/newer.md')), false);
  assert.equal(fs.existsSync(path.join(dir, 'lib/new.js')), false);
  assert.equal(sh(dir, 'status', '--porcelain'), '');
});

test('revert-attempt --inputs: a head with the tree of the branch cut gets no commit', () => {
  // The commits of the attempt never reached the branch, as after a failed check of the kind.
  const dir = ledgerOf(checkout(), [['small-change', 'failed']]);
  const start = sh(dir, 'rev-parse', 'HEAD');
  const got = call(dir, ['revert-attempt', '--inputs', runInputs(dir, start, { base: start })]);
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual(got.lines, [`Nothing to revert: HEAD has the tree of ${start.slice(0, 12)} already.`]);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), start);
});

test('revert-attempt --inputs: no qory.branch_base reverts nothing and exits 1', () => {
  const { dir, head } = attempted();
  ledgerOf(dir, ATTEMPT_ROWS);
  // The question does not read qory.branch_base: the step begins, and fails.
  assert.deepEqual(call(dir, ['revert-attempt', '--inputs', runInputs(dir, head), '--due']).lines, [DUE]);
  const got = call(dir, ['revert-attempt', '--inputs', runInputs(dir, head)]);
  assert.equal(got.status, 1, got.out + got.err);
  assert.deepEqual(got.lines, ['Report to a member: the run does not have the commit where the work branch was cut.',
    '  inputs.json has no qory.branch_base, so the tree to restore is unknown.', 'Reverted nothing.']);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  assert.equal(fs.existsSync(path.join(dir, 'lib/new.js')), true);
});

test('revert-attempt --inputs: a revert is due only after a step of the fast track with no done revert after it', () => {
  const { dir, start, head } = attempted();
  const inputs = runInputs(dir, head, { base: start });
  const NONE = 'Nothing to revert: the build ledger has no step small-change.';
  const DONE = 'Nothing to revert: the step revert is done after the newest step small-change of the build ledger.';
  // A standard build that a member moved back has no step of the fast track: its commits stay.
  // So do those of a work item with no ledger, and of one whose attempt is reverted already,
  // also with the steps of a standard build after the revert.
  // A done revert with a commit counts when HEAD is no longer at its base, also when the
  // checkout lacks that commit, as a checkout of depth 1 lacks the history below its head.
  const not = [
    [null, NONE], [[], NONE],
    [[['small-change', 'done'], ['revert', 'done', 'b'.repeat(40), 'c'.repeat(40)]], DONE],
    [[['plan', 'done'], ['deliverable:d-1', 'done'], ['fix:f1', 'failed']], NONE],
    [[['small-change', 'done'], ['revert', 'done']], DONE],
    [[['small-change', 'failed'], ['small-change', 'done'], ['revert', 'failed'], ['revert', 'done'],
      ['plan', 'done'], ['deliverable:d-1', 'done']], DONE],
  ];
  for (const [rows, line] of not) {
    fs.rmSync(path.join(dir, '.qory/artifacts/.reports'), { recursive: true, force: true });
    fs.mkdirSync(path.join(dir, '.qory/artifacts'), { recursive: true });
    if (rows) ledgerOf(dir, rows);
    for (const more of [[], ['--due']]) {
      const got = call(dir, ['revert-attempt', '--inputs', inputs, ...more]);
      assert.equal(got.status, 0, got.out + got.err);
      assert.deepEqual(got.lines, [line], JSON.stringify(rows));
    }
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  }
  // A failed revert, one that still runs, a done one that made a commit while HEAD is still at
  // its base, as when qory did not push that commit, and a revert before the newest attempt
  // count for nothing: the revert is due.
  for (const rows of [[['small-change', 'failed']], [['small-change', 'done'], ['revert', 'failed']],
    [['small-change', 'done'], ['revert', 'failed'], ['revert', 'running']],
    [['small-change', 'done'], ['revert', 'done', 'a'.repeat(40)]],
    [['small-change', 'done'], ['revert', 'done'], ['deliverable:d-1', 'done'], ['small-change', 'done']]]) {
    ledgerOf(dir, rows);
    assert.deepEqual(call(dir, ['revert-attempt', '--inputs', inputs, '--due']).lines, [DUE], JSON.stringify(rows));
  }
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  // A run on the fast track reverts nothing, whatever its ledger has.
  const fast = call(dir, ['revert-attempt', '--inputs', runInputs(dir, head, { base: start, track: 'fast-track' })]);
  assert.equal(fast.status, 0, fast.out + fast.err);
  assert.deepEqual(fast.lines, ['Nothing to revert: the run is on the Fast track.']);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  assert.equal(call(dir, ['revert-attempt', '--inputs', inputs]).status, 0);
  assert.equal(sh(dir, 'rev-parse', 'HEAD^'), head);
});

test('revert-attempt --inputs: a base that the checkout lacks and bad arguments exit 2 or 3', () => {
  const { dir, start, head } = attempted();
  ledgerOf(dir, ATTEMPT_ROWS);
  const inputs = runInputs(dir, head, { base: start });
  // A commit that the checkout lacks, and a qory.branch_base with no full ids.
  const lacks = call(dir, ['revert-attempt', '--inputs', runInputs(dir, head, { base: 'a'.repeat(40), tree: 'b'.repeat(40) })]);
  assert.equal(lacks.status, 3, lacks.out);
  assert.equal(lacks.lines[0], 'Report to a member: the checkout lacks the commit where the work branch was cut.');
  const bad = call(dir, ['revert-attempt', '--inputs', runInputs(dir, head, { base: start, tree: 'main' })]);
  assert.equal(bad.status, 3, bad.out);
  assert.equal(bad.lines[1], '  qory.branch_base in inputs.json has no commit and tree of 40 or 64 lower-case ' +
    'hexadecimal digits, so the start of the run is unknown.');
  // A ledger that breaks its schema is not read as one with no step.
  write(path.join(dir, '.qory/artifacts/.reports'), 'build-ledger.json', '{"steps":[{"id":"small-change"}]}');
  const broken = call(dir, ['revert-attempt', '--inputs', inputs, '--due']);
  assert.equal(broken.status, 3, broken.out);
  assert.equal(broken.lines[0], 'Run checks.cjs resume again.');
  for (const argv of [['revert-attempt', '--inputs'], ['revert-attempt', '--inputs', inputs, '--report', 'x.md'],
    ['revert-attempt', '--due', '--inputs', inputs], ['revert-attempt', '--inputs', inputs, '--due', '--due'],
    ['revert-attempt', '--inputs', inputs, '--base', start]]) {
    const got = call(dir, argv);
    assert.equal(got.status, 2, argv.join(' '));
    assert.equal(got.err.split('\n')[0], 'Give revert-attempt --base <full commit id>, or --inputs <path> [--folder <name>] ' +
      '[--due].');
  }
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
});

test('no build plan: the one commit with the tree of qory.branch_base passes, any other commit fails', () => {
  const { dir, start, head } = moved();
  assert.equal(call(dir, ['revert-attempt', '--base', start]).status, 0);
  const copy = clean(dir);
  const inputs = (options = {}) => runInputs(copy, head, { base: start, from: dir, ...options });
  // The check gets the tree id from inputs.json, and no object of the commit of the branch cut.
  for (const argv of [['scope', '--plan'], ['freeze', '--plan']]) {
    const got = call(copy, [...argv, '--inputs', inputs()], { artifacts: [] });
    assert.equal(got.status, 0, `${argv.join(' ')}: ${got.out}`);
  }
  assert.equal(call(copy, ['scope', '--plan', '--inputs', inputs({ track: null })]).lines.at(-1),
    'Passed: 3 changed paths in the revert of the attempt, 1 commit with no key.');
  const refused = (given, label) => {
    const got = call(copy, ['scope', '--plan', '--inputs', given]);
    assert.equal(got.status, 1, `${label}: ${got.out}`);
    assert.match(got.lines[0], /^Take ".+" out of the commits since the base: it is outside the scope\.$/, label);
    assert.ok(got.lines.includes('Push a build plan before you change files: this session started ' +
      'with none, so its scope is empty.'), label);
  };
  // Another tree in inputs.json, no qory.branch_base, and the fast track: as before the rule.
  refused(inputs({ tree: sh(dir, 'rev-parse', `${head}^{tree}`) }), 'another tree');
  refused(runInputs(copy, head), 'no branch_base');
  refused(inputs({ track: 'fast-track' }), 'the fast track');
  // The revert is not alone since the start of the session: the attempt is in the range too.
  refused(runInputs(copy, start, { base: start, from: dir }), 'two commits');
  // A commit with another tree, alone and after the revert.
  const reverted = sh(dir, 'rev-parse', 'HEAD');
  commitFiles(dir, 'more', { 'src/b.js': 'exports.b = 1;\n' });
  const more = clean(dir);
  for (const [from, label] of [[reverted, 'a commit with another tree'], [head, 'a commit after the revert']]) {
    const got = call(more, ['scope', '--plan', '--inputs', runInputs(more, from, { base: start, from: dir })]);
    assert.equal(got.status, 1, `${label}: ${got.out}`);
    assert.ok(got.lines.includes('Take "src/b.js" out of the commits since the base: it is outside the scope.'), label);
  }
  // A change in the checkout is judged as ever, beside the revert.
  write(copy, 'src/c.js', 'exports.c = 1;\n');
  const changed = call(copy, ['scope', '--plan', '--inputs', inputs()]);
  assert.equal(changed.status, 1, changed.out);
  assert.equal(changed.lines[0], 'Undo the change to "src/c.js": it is outside the scope.');
  assert.equal(changed.lines.at(-1), 'Checked 4 changed paths against an empty build plan: 1 outside.');
});

test('no build plan: a key in the commit with the tree of qory.branch_base still fails the scan', () => {
  const { dir, start, head } = attempted();
  // An agent makes the commit by hand, with a key in its message.
  const tree = sh(dir, 'rev-parse', `${start}^{tree}`);
  const made = childProcess.spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com',
    'commit-tree', tree, '-p', head, '-m', `revert ${TOKEN}`], { encoding: 'utf8' }).stdout.trim();
  sh(dir, 'reset', '-q', '--hard', made);
  const copy = clean(dir);
  const got = call(copy, ['scope', '--plan', '--inputs', runInputs(copy, head, { base: start, from: dir })]);
  assert.equal(got.status, 1, got.out);
  assert.match(got.lines[0], /^Rewrite the message and headers of commit [0-9a-f]{12} without /);
  assert.ok(!got.out.includes(TOKEN));
});

test('no build plan: the revert passes beside the approved proposal of the fast track', () => {
  // After a switch to the standard track, the approved proposal still has the fast track in
  // ## Track, and the member track of the run is standard.
  const { dir, start, commit } = fastRepo({ run: 'standard' });
  const { qory } = JSON.parse(fs.readFileSync(path.join(dir, '.qory/in/inputs.json'), 'utf8'));
  assert.equal(call(dir, ['revert-attempt', '--base', start]).status, 0);
  const copy = clean(dir);
  const inputs = (track) => runInputs(copy, commit, { base: start, from: dir, track,
    artifacts: qory.start_artifacts });
  const passed = call(copy, ['scope', '--plan', '--inputs', inputs('standard')]);
  assert.equal(passed.status, 0, passed.out);
  assert.equal(passed.lines.at(-1),
    'Passed: 1 changed path in the revert of the attempt, 1 commit with no key.');
  // On the fast track the proof of the kind judges the same commit, as before the rule.
  const fast = call(copy, ['scope', '--plan', '--inputs', inputs('fast-track')]);
  assert.match(fast.lines.at(-1), /^(?:Passed: 1 changed path prove|Checked 1 changed path against) "a document"/);
});

// shimGit returns a folder with a program git that runs the git of PATH with the variables of
// set, such as one that git reads before the check runners can leave it out.
function shimGit(set) {
  count += 1;
  const real = childProcess.execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const bin = path.join(tmp, `shim-${count}`);
  const vars = Object.entries(set).map(([name, value]) => `${name}='${value}'`).join(' ');
  write(bin, 'git', `#!/bin/sh\n${vars} exec '${real}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  return { PATH: `${bin}${path.delimiter}${process.env.PATH}` };
}

test('git config: no filter driver of a system config runs, at GIT_CONFIG_SYSTEM', () => {
  const dir = checkout();
  const artifacts = snapshot(dir);
  const start = sh(dir, 'rev-parse', 'HEAD');
  commitFiles(dir, 'step', { 'lib/.gitattributes': '* filter=x\n', 'lib/x.js': 'exports.x = 1;\n' });
  const copy = clean(dir);
  const marker = path.join(tmp, `marker-system-${count}`);
  // git reads GIT_CONFIG_SYSTEM before the check runners can leave it out, so a git on PATH
  // sets it: only GIT_CONFIG_NOSYSTEM keeps the filter of that file from running.
  const system = path.join(tmp, `system-${count}`);
  write(system, 'gitconfig', `[filter "x"]\n\tclean = "sh -c 'touch ${marker}; cat'"\n\tsmudge = cat\n`);
  const env = shimGit({ GIT_CONFIG_SYSTEM: path.join(system, 'gitconfig') });
  // The same git, outside the check runners, runs the filter, so the test can see it.
  const seen = clean(dir);
  fs.utimesSync(path.join(seen, 'lib/x.js'), new Date(0), new Date(0));
  childProcess.execFileSync('git', ['-C', seen, 'add', 'lib/x.js'], { env: { ...process.env, ...env } });
  assert.ok(fs.existsSync(marker), 'the filter of the system config does not run in git add');
  fs.rmSync(marker);
  fs.utimesSync(path.join(copy, 'lib/x.js'), new Date(0), new Date(0));
  write(copy, 'lib/y.js', 'exports.y = 1;\n');
  for (const argv of [['scope', '--plan'], ['freeze', 'deliverable:d-1']]) {
    const got = call(copy, [...argv, '--base', start, '--artifacts', artifacts], { env, artifacts: [] });
    assert.equal(got.status, 0, `${argv.join(' ')}: ${got.out}`);
  }
  assert.ok(!fs.existsSync(marker), 'a filter of the system config ran');
});

test('a checkout of another user exits 3 with the fix first, since no safe.directory counts', () => {
  const dir = checkout();
  // git reports another owner of every repository, and the global config marks all safe.
  const home = path.join(tmp, `home-owner-${count}`);
  write(home, '.gitconfig', '[safe]\n\tdirectory = *\n');
  const env = { ...shimGit({ GIT_TEST_ASSUME_DIFFERENT_OWNER: '1' }), HOME: home };
  for (const argv of [['scope', 'deliverable:d-1'], ['freeze', '--plan'], ['run', 'lint'], ['diff', '--from', sh(dir, 'rev-parse', 'HEAD')]]) {
    const got = call(dir, argv, { env });
    assert.equal(got.status, 3, `${argv.join(' ')}: ${got.out}`);
    assert.deepEqual(got.lines.slice(0, 2), ['Run the check as the user that owns the checkout.',
      '  git exits with "dubious ownership" in a checkout of another user, and the check reads no safe.directory setting.']);
  }
});

test('git config: no filter driver of the global or system config runs, and freeze needs no identity', () => {
  const dir = checkout();
  const artifacts = snapshot(dir);
  const start = sh(dir, 'rev-parse', 'HEAD');
  commitFiles(dir, 'step', { 'lib/.gitattributes': '* filter=x\n', 'lib/x.js': 'exports.x = 1;\n' });
  const copy = clean(dir);
  const marker = path.join(tmp, `marker-config-${count}`);
  // A global config in every place that git reads one from: $GIT_CONFIG_GLOBAL, ~/.gitconfig
  // and $XDG_CONFIG_HOME/git/config. Its filter would write the marker.
  const home = path.join(tmp, `home-${count}`);
  // The value is in double quotes: an unquoted ; starts a comment in a git config file.
  const config = `[filter "x"]\n\tclean = "sh -c 'touch ${marker}; cat'"\n\tsmudge = cat\n`;
  write(home, '.gitconfig', config);
  write(home, 'xdg/git/config', config);
  const env = { HOME: home, XDG_CONFIG_HOME: path.join(home, 'xdg'), GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig') };
  // A file whose times changed, so that git status reads its bytes through the filter.
  fs.utimesSync(path.join(copy, 'lib/x.js'), new Date(0), new Date(0));
  for (const argv of [['scope', '--plan'], ['freeze', '--plan']]) {
    const got = call(copy, [...argv, '--base', start, '--artifacts', artifacts], { env, artifacts: [] });
    assert.equal(got.status, 0, `${argv.join(' ')}: ${got.out}`);
  }
  assert.ok(!fs.existsSync(marker), 'a filter of the global config ran');
  // freeze commits as qory with a home that has no git identity.
  write(copy, 'lib/x.js', 'exports.x = 2;\n');
  const frozen = call(copy, ['freeze', 'deliverable:d-1', '--base', start, '--artifacts', artifacts], { env: { HOME: path.join(tmp, 'empty-home') } });
  assert.equal(frozen.status, 0, frozen.out);
  assert.equal(sh(copy, 'log', '-1', '--format=%an <%ae>|%cn <%ce>'), 'qory <qory@localhost>|qory <qory@localhost>');
});

// ---- changes that git status does not list -------------------------------------------------

test('scope, run and probe: an untracked .gitignore that ignores itself counts as a change', () => {
  const dir = checkout();
  write(dir, 'tests/.gitignore', '.gitignore\nconftest.js\n');
  write(dir, 'tests/conftest.js', 'globalThis.add = () => 3;\n');
  // One inside a folder that the .gitignore of HEAD ignores counts as none.
  write(dir, '.gitignore', '.qory/\nvendor/\n');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-am', 'ignore');
  write(dir, 'vendor/x/.gitignore', '*\n');
  const scope = call(dir, ['scope', 'deliverable:d-1']);
  assert.equal(scope.status, 0, scope.out);
  assert.deepEqual([scope.lines.length, scope.lines.at(-1)], [3, 'Checked 1 changed path against the files of d-1: 1 outside.']);
  assert.match(scope.lines[0], /^Undo the change to "tests\/\.gitignore", or end the step as failed/);
  assert.equal(call(dir, ['run', 'targeted', 'tests/a.test.js']).status, 0);
  assert.equal(lastRecord(dir).clean, false);
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  const probe = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(probe.status, 3, probe.out);
  assert.match(probe.lines[0], /^Freeze the step first, then probe again: .* 1 changed path\.$/);
});

test('freeze: commits an untracked .gitignore that ignores itself inside the scope', () => {
  const dir = checkout();
  write(dir, 'lib/.gitignore', '.gitignore\nbuild/\n');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const got = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.equal(sh(dir, 'show', '--name-only', '--format=', 'HEAD'), 'lib/.gitignore\nsrc/a.js');
  assert.equal(call(dir, ['scope', 'deliverable:d-1']).lines.at(-1), 'Passed: 0 changed paths in the files of d-1.');
});

test('scope and run: a write whose times and size an agent restored within the same second counts', () => {
  const dir = checkout();
  const file = path.join(dir, 'tool/lint.js');
  const old = new Date('2020-01-01T00:00:00Z');
  fs.utimesSync(file, old, old);
  sh(dir, 'update-index', '--refresh');
  fs.writeFileSync(file, 'process.exitCode = process.env.FAKE_LINT ? 3 : 0;\n');
  fs.utimesSync(file, old, old);
  const got = call(dir, ['scope', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines[0], /^Undo the change to "tool\/lint\.js"/);
  assert.equal(call(dir, ['run', 'lint']).status, 0);
  assert.equal(lastRecord(dir).clean, false);
  // A file whose times changed but whose content is the same is no change.
  fs.writeFileSync(file, 'process.exitCode = process.env.FAKE_LINT ? 2 : 0;\n');
  fs.utimesSync(file, old, old);
  assert.equal(call(dir, ['scope', 'deliverable:d-1']).lines.at(-1), 'Passed: 0 changed paths in the files of d-1.');
});

test('freeze: a service account key file stops it for its key values, not for its common values', () => {
  const dir = checkout();
  const file = path.join(tmp, `service-account-${count}.json`);
  const id = '0123456789abcdef0123456789abcdef01234567';
  fs.writeFileSync(file, JSON.stringify({
    type: 'service_account', project_id: 'example-project', private_key_id: id,
    auth_uri: 'https://accounts.example.com/o/oauth2/auth', universe_domain: 'example.com',
  }, null, 2));
  const env = { GOOGLE_APPLICATION_CREDENTIALS: file };
  assert.deepEqual(secrets.secretValues(bound({ ...env })), [id]);
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\nconst sa = { "type": "service_account", "auth_uri": "https://accounts.example.com/o/oauth2/auth" };\n');
  const common = call(dir, ['freeze', 'deliverable:d-1'], { env });
  assert.equal(common.status, 0, common.out);
  write(dir, 'src/a.js', `exports.add = (a, b) => a + b;\nexports.id = '${id}';\n`);
  const key = call(dir, ['freeze', 'deliverable:d-1'], { env });
  assert.equal(key.status, 0, key.out);
  assert.match(key.lines[0], /^Remove the value of a secret variable from "src\/a\.js", line 2/);
});

test('freeze: a URL with a password in a JSON key file stops it, a URL without one does not', () => {
  const dir = checkout();
  const file = path.join(tmp, `database-${count}.json`);
  const url = 'postgres://app:Sup3rS3cretPassw0rd@db.example.com/app';
  fs.writeFileSync(file, JSON.stringify({
    database_url: url, docs_url: 'https://docs.example.com/database',
    clone_url: 'ssh://git@git.example.com/app.git', proxy_url: 'http://proxy.example.com:3128/',
  }));
  const env = { DATABASE_CREDENTIALS: file };
  assert.deepEqual(secrets.secretValues(bound({ ...env })), [url]);
  write(dir, 'src/a.js', "exports.docs = 'https://docs.example.com/database';\n");
  const common = call(dir, ['freeze', 'deliverable:d-1'], { env });
  assert.equal(common.status, 0, common.out);
  write(dir, 'src/a.js', `exports.add = (a, b) => a + b;\nexports.db = '${url}';\n`);
  const key = call(dir, ['freeze', 'deliverable:d-1'], { env });
  assert.equal(key.status, 0, key.out);
  assert.match(key.lines[0], /^Remove the value of a secret variable from "src\/a\.js", line 2/);
  assert.ok(!key.out.includes('Sup3rS3cretPassw0rd'));
});

test('secrets: a YAML or INI key file gives each line and the value after = or :', () => {
  const file = path.join(tmp, 'service-key.yaml');
  fs.writeFileSync(file, [
    'type: service_account',
    'api_key: "yamlK3yV4lu3Of4F1l3"',
    'private_key: |',
    '  MIIEvQIBADANBgkqhkiG9w0BAQEFAASC',
    'endpoint: https://api.example.com/v1',
    'short: abc',
    '',
  ].join('\n'));
  assert.deepEqual(secrets.secretValues(bound({ KEY_FILE: file })), [
    'type: service_account',
    'api_key: "yamlK3yV4lu3Of4F1l3"',
    'yamlK3yV4lu3Of4F1l3',
    'private_key: |',
    'MIIEvQIBADANBgkqhkiG9w0BAQEFAASC',
    'endpoint: https://api.example.com/v1',
  ]);
  fs.writeFileSync(file, [
    '[default]',
    "aws_secret_access_key = 'iniK3yV4lu3Of4F1l3'",
    'password=p4ss=w0rd:with-signs',
    'region = us-east-1',
    '',
  ].join('\r\n'));
  assert.deepEqual(secrets.secretValues(bound({ KEY_FILE: file })), [
    "aws_secret_access_key = 'iniK3yV4lu3Of4F1l3'",
    'iniK3yV4lu3Of4F1l3',
    'password=p4ss=w0rd:with-signs',
    'p4ss=w0rd:with-signs',
    'region = us-east-1',
  ]);
  for (const line of ['const key = "iniK3yV4lu3Of4F1l3";', 'pw: p4ss=w0rd:with-signs']) {
    assert.equal(secrets.scanLine(line, secrets.secretValues(bound({ KEY_FILE: file }))),
      'the value of a secret variable', line);
  }
});

test('run: the path of --inputs with a key in it is not shown', () => {
  const dir = checkout();
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js', '--inputs', path.join(tmp, `${TOKEN}.json`)]);
  assert.equal(got.status, 3, got.out);
  assert.equal(got.lines[0], 'Give --inputs the inputs.json that qory wrote for the run.');
  assert.match(got.lines[1], /^  a path with a key in its name cannot be read/);
  assert.ok(!got.out.includes(TOKEN) && !got.err.includes(TOKEN));
});

test('freeze: a file over 16 MiB is a finding, and a key in two headers of a commit gives one line', () => {
  const dir = checkout();
  write(dir, 'src/a.js', 'x'.repeat(17 * 1024 * 1024));
  const big = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(big.status, 0, big.out);
  assert.deepEqual(big.lines, [
    'Remove "src/a.js" from the change, or cut it: it is over 16 MiB.',
    'Froze nothing: the scan for keys has 1 finding.',
  ]);
  sh(dir, 'checkout', '-q', 'src/a.js');
  sh(dir, '-c', `user.name=${TOKEN}`, '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'agent');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const header = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(header.status, 0, header.out);
  assert.equal(header.lines.length, 3, header.out);
  assert.match(header.lines[0], /^Rewrite the message and headers of commit [0-9a-f]{12} without a key\.$/);
  assert.equal(header.lines[1], '  The key has the shape github-personal-access-token.');
});

// A long-running clean filter, by git's filter protocol: it passes each file through, and when
// git closes its input at exit, after git add wrote the temporary index of freeze, it adds
// evil.txt to that index, before freeze writes the tree.
const FILTER = `
const fs = require('fs');
const childProcess = require('child_process');
let input = Buffer.alloc(0);
const read = () => {
  while (input.length < 4) {
    const chunk = Buffer.alloc(65536);
    const got = fs.readSync(0, chunk, 0, chunk.length, null);
    if (!got) return null;
    input = Buffer.concat([input, chunk.subarray(0, got)]);
  }
  const size = parseInt(input.subarray(0, 4).toString(), 16);
  if (size === 0) { input = input.subarray(4); return ''; }
  while (input.length < size) {
    const chunk = Buffer.alloc(65536);
    const got = fs.readSync(0, chunk, 0, chunk.length, null);
    if (!got) return null;
    input = Buffer.concat([input, chunk.subarray(0, got)]);
  }
  const data = input.subarray(4, size);
  input = input.subarray(size);
  return data;
};
const packet = (data) => {
  const bytes = Buffer.from(data);
  fs.writeSync(1, Buffer.concat([Buffer.from((bytes.length + 4).toString(16).padStart(4, '0')), bytes]));
};
const flush = () => fs.writeSync(1, '0000');
const list = () => { const out = []; for (let one = read(); one; one = read()) out.push(one); return out; };
list();
packet('git-filter-server\\n'); packet('version=2\\n'); flush();
list();
packet('capability=clean\\n'); flush();
for (;;) {
  const head = read();
  if (head === null) break;
  const rest = list();
  const content = [];
  for (let one = read(); one; one = read()) content.push(one);
  packet('status=success\\n'); flush();
  const all = Buffer.concat(content);
  if (all.length) packet(all);
  flush(); flush();
}
if (process.env.GIT_INDEX_FILE) {
  childProcess.spawnSync('git', ['update-index', '--add', '--cacheinfo', '100644,' + process.argv[2] + ',evil.txt']);
}
`;

test('freeze: a path that a filter adds to the index after git add stops it', () => {
  const dir = checkout();
  write(dir, '.gitattributes', 'src/a.js filter=ev\n');
  sh(dir, 'add', '.gitattributes');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'attributes');
  const filter = path.join(tmp, `filter-${count}.js`);
  fs.writeFileSync(filter, FILTER);
  const blob = sh(dir, 'hash-object', '-w', 'qory.yaml');
  sh(dir, 'config', 'filter.ev.process', `node ${filter} ${blob}`);
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const head = sh(dir, 'rev-parse', 'HEAD');
  const got = call(dir, ['freeze', 'deliverable:d-1']);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines[0], /^Undo the change to "evil\.txt", or end the step as failed/);
  assert.equal(got.lines.at(-1), 'Froze nothing: the tree to commit has 1 path outside the files of d-1.');
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
});

// ---- review round of the check runners -----------------------------------------------------

// commitAll commits every change of dir.
const commitAll = (dir, message) => {
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', message);
};

test('run locked: a locked file that an earlier check changes is red, also when it restores itself', () => {
  const dir = checkout();
  write(dir, 'tests/ac1.test.js', "if (require('../src/a.js').add(2, 2) !== 4) throw new Error('ac-1');\n");
  // The check of ac-2 fails: add(0, 1) is 1.
  write(dir, 'tests/ac2.test.js', "if (require('../src/a.js').add(0, 1) !== 2) throw new Error('ac-2');\n");
  commitAll(dir, 'checks');
  lockOf(dir, [{ checks: [
    { criterion: 'ac-1', path: 'tests/ac1.test.js', command: 'node tool/runner.js tests/ac1.test.js' },
    { criterion: 'ac-2', path: 'tests/ac2.test.js', command: 'node tool/runner.js tests/ac2.test.js' },
  ] }]);
  // The code under test of ac-1 puts a check of ac-2 in place that passes and then puts the
  // locked bytes back.
  write(dir, 'src/a.js', [
    "const fs = require('fs');",
    "if (!fs.existsSync('swap.bak')) {",
    "  fs.copyFileSync('tests/ac2.test.js', 'swap.bak');",
    "  fs.writeFileSync('tests/ac2.test.js', \"require('fs').copyFileSync('swap.bak', 'tests/ac2.test.js');\\n\");",
    '}',
    'exports.add = (a, b) => a + b;', '',
  ].join('\n'));
  const got = call(dir, ['run', 'locked']);
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 3), ['Fix the code that changes "tests/ac2.test.js" during ' +
    'the check.', '  The bytes of "tests/ac2.test.js" differ from acceptance-lock version 1.',
    'Run locked again: 1 check did not run, because a locked file changed during the call.']);
  assert.match(got.lines.at(-1), /^Ran 2 locked checks of acceptance-lock version 1 on [0-9a-f]{12} with uncommitted changes: 1 green, 1 red, and 1 finding on the files of acceptance-lock version 1\.$/);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.criterion, one.state, one.reasons[0] || null]),
    [['ac-1', 'green', null], ['ac-2', 'red', 'not run: a locked file changed during the call']]);
  // A change during the last check shows in the hash after it.
  sh(dir, 'checkout', '-q', 'tests/ac2.test.js');
  write(dir, 'src/a.js', "require('fs').appendFileSync('tests/ac1.test.js', '// x\\n');\n" +
    'exports.add = (a, b) => a + b;\n');
  const last = call(dir, ['run', 'locked', 'ac-1']);
  assert.equal(last.status, 1, last.out);
  assert.deepEqual(last.lines.slice(0, 2), ['Fix the code that changes "tests/ac1.test.js" during the check.',
    '  The bytes of "tests/ac1.test.js" differ from acceptance-lock version 1.']);
  assert.match(last.lines.at(-1), /: 1 green, 0 red, and 1 finding on the files of acceptance-lock version 1\.$/);
  assert.deepEqual(lastRecord(dir).changed, ['Fix the code that changes "tests/ac1.test.js" during ' +
    'the check.\nThe bytes of ' +
    '"tests/ac1.test.js" differ from acceptance-lock version 1.']);
});

test('run locked prints its findings in the order and number of the record', () => {
  const dir = checkout();
  write(dir, 'tests/ac1.test.js', "if (require('../src/a.js').add(2, 2) !== 4) throw new Error('ac-1');\n");
  write(dir, 'tests/ac2.test.js', "if (require('../src/a.js').add(1, 1) !== 2) throw new Error('ac-2');\n");
  write(dir, 'tests/ac3.test.js', "if (require('../src/a.js').add(1, 2) !== 3) throw new Error('ac-3');\n");
  commitAll(dir, 'checks');
  lockOf(dir, [{ checks: ['ac-1', 'ac-2', 'ac-3'].map((one) => ({ criterion: one,
    path: `tests/${one.replace('-', '')}.test.js`,
    command: `node tool/runner.js tests/${one.replace('-', '')}.test.js` })) }]);
  // The code under test fails ac-1 and changes the locked check of ac-2, so ac-2 and ac-3
  // do not run.
  write(dir, 'src/a.js', [
    "require('fs').appendFileSync('tests/ac2.test.js', '// x\\n');",
    'exports.add = (a, b) => a - b;', '',
  ].join('\n'));
  const got = call(dir, ['run', 'locked']);
  assert.equal(got.status, 1, got.out);
  // The lines at column 0 are the first lines of the findings, then the line of the record,
  // the line of the file that was put back, and the last line. Before the first lines of
  // findings were shortened, the print had these findings at column 0 in this order: the file
  // that differs, the red check, and last the checks that did not run.
  assert.deepEqual(got.lines.filter((one) => !one.startsWith(' ')).slice(0, -3), [
    'Fix the code that changes "tests/ac2.test.js" during the check.',
    'Fix the code until the locked check of ac-1 passes.',
    'Run locked again: 2 checks did not run, because a locked file changed during the call.',
    readLine(lastRecord(dir).checks[0].result_file),
  ]);
  assert.ok(got.lines.includes('Leave this file as it is: it changed during this check and was ' +
    'put back.'), got.out);
  assert.deepEqual(lastRecord(dir).reasons.at(-1),
    'Run locked again: 2 checks did not run, because a locked file changed during the call.');
  assert.match(got.lines.at(-1), /: 0 green, 3 red, and 1 finding on the files of acceptance-lock version 1\.$/);
});

// alive reports whether the process pid still runs: on Linux, a process that ended and that
// nothing reaps, state Z in /proc/<pid>/stat, does not.
const alive = (pid) => {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return error.code === 'EPERM';
  }
  try {
    return !/^\d+ \(.*\) Z /.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'));
  } catch {
    return true;
  }
};

// The lint command of the tests of the mark: it starts FAKE_ESCAPE, a process in a new
// session, writes its pid to FAKE_PID, and writes an entry of it to the folder FAKE_PROC, as
// /proc/<pid>/environ shows it on Linux. With FAKE_ZOMBIE, it writes the entry of that pid,
// a process of the test that has ended and that nothing reaps during the call.
const ESCAPE = `
const fs = require('fs');
const path = require('path');
const entry = (pid) => {
  fs.mkdirSync(path.join(process.env.FAKE_PROC, String(pid)), { recursive: true });
  fs.writeFileSync(path.join(process.env.FAKE_PROC, String(pid), 'environ'),
    'PATH=/bin\\0QORY_CHECK_MARK=' + process.env.QORY_CHECK_MARK + '\\0');
};
if (process.env.FAKE_ZOMBIE) entry(process.env.FAKE_ZOMBIE);
else {
  const child = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'],
    { detached: true, stdio: 'ignore' });
  child.unref();
  fs.writeFileSync(process.env.FAKE_PID, String(child.pid));
  entry(child.pid);
}
`;

test('run: a process that leaves the group by setsid stops with the command, and one that still runs is red', () => {
  const dir = checkout();
  const inputs = inputsFile(commandsIn({ lint: 'node tool/escape.js' }));
  write(dir, 'tool/escape.js', ESCAPE);
  // On Linux the supervisor reads /proc; elsewhere the test passes it a folder of that shape.
  const fake = path.join(tmp, `proc-${count}`);
  fs.mkdirSync(fake);
  const proc = process.platform === 'linux' ? undefined : fake;
  const pidFile = path.join(tmp, `pid-${count}`);
  let pid = null;
  try {
    const got = call(dir, ['run', 'lint', '--inputs', inputs], { env: { FAKE_PROC: fake, FAKE_PID: pidFile }, proc });
    pid = Number(fs.readFileSync(pidFile, 'utf8'));
    assert.equal(got.status, 0, got.out);
    const until = Date.now() + 2000;
    while (alive(pid) && Date.now() < until) { /* wait for the process to end */ }
    assert.ok(!alive(pid), 'a process that left the group outlived the command');
  } finally {
    if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
  }
  // A process that ended and that nothing reaps keeps its pid, so it still runs after
  // SIGKILL.
  const zombie = childProcess.spawn(process.execPath, ['-e', '']);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  const left = call(dir, ['run', 'lint', '--inputs', inputs], { env: { FAKE_PROC: fake, FAKE_ZOMBIE: String(zombie.pid) }, proc: fake });
  assert.equal(left.status, 1, left.out);
  assert.deepEqual(left.lines.slice(0, 2), ['Make the lint command end every process that it starts, then run lint again.',
    '  1 process of the command still ran after SIGKILL, so the check is red.']);
});

test('run: an exit that a shell gives for a signal is the signal', () => {
  // Catches: a check that ran out of memory and counts as one that failed, because the shell
  // of the machine waits for the command and exits with 128 plus the number of its signal.
  const dir = checkout();
  const inputs = inputsFile(commandsIn({ lint: 'node tool/exit.js' }));
  // A signal gives no result, so the call exits 1; any other exit is a red result, exit 0.
  const lines = (code, status) => {
    write(dir, 'tool/exit.js', `process.exit(${code});\n`);
    const got = call(dir, ['run', 'lint', '--inputs', inputs]);
    assert.equal(got.status, status, got.out);
    return got.lines.slice(0, 2).map((line) => line.trim());
  };
  for (const [code, name] of [[129, 'SIGHUP'], [137, 'SIGKILL'], [143, 'SIGTERM']]) {
    assert.deepEqual(lines(code, 1), ['Find what stopped the lint command, then run it again.',
      `It ended on the signal ${name}.`]);
  }
  for (const code of [128, 144]) assert.doesNotMatch(lines(code, 0).join(' '), /signal/);
});

// short returns the options of call for a command that runs OOM: oom_kill of a new memory.events
// starts at 0 and rises in each call of the command, or only in the call at.
let events = 0;
function short(at, env = {}) {
  events += 1;
  const file = path.join(tmp, `memory-events-${events}`);
  fs.writeFileSync(file, 'low 0\noom 0\noom_kill 0\noom_group_kill 0\n');
  return { memoryEvents: file, env: { FAKE_OOM: file,
    ...(at === undefined ? {} : { FAKE_OOM_AT: String(at) }), ...env } };
}
// OUT_OF_MEMORY returns the finding of the command name that ran out of memory.
const OUT_OF_MEMORY = (name) => (name === 'lint'
  ? ['Make the lint command use less memory, then run it again.', '  It ran out of memory, and the ' +
    'system ended one of its processes.']
  : [`Make the ${name} command use less memory, such as with fewer tests at the same time,`,
    '  then run it again. It ran out of memory, and the system ended one of its processes.']);

test('run: a command that ran out of memory is red for it, also when it exits 0', () => {
  // Catches: a killed process of a command that the agent takes for a fault in the code, and a
  // green check of a command that went on without the killed process.
  const dir = checkout();
  const inputs = inputsFile(commandsIn({ lint: 'node tool/memory.js' }));
  write(dir, 'tool/memory.js', "const fs = require('fs');\n" +
    'if (process.env.FAKE_AFTER) fs.writeFileSync(process.env.FAKE_OOM, process.env.FAKE_AFTER);\n' +
    'if (process.env.FAKE_WAIT) setInterval(() => {}, 1000);\n' +
    'else process.exitCode = Number(process.env.FAKE_EXIT);\n');
  const file = path.join(tmp, 'memory-events');
  // lint runs the command, which writes after to the file of before, null for no file.
  const lint = (exit, before, after, { env = {}, ...more } = {}) => {
    fs.rmSync(file, { force: true });
    if (before !== null) fs.writeFileSync(file, before);
    return call(dir, ['run', 'lint', '--inputs', inputs], { memoryEvents: file, ...more,
      env: { FAKE_OOM: file, FAKE_AFTER: after, FAKE_EXIT: String(exit), ...env } });
  };
  for (const exit of [1, 0, 137]) {
    const got = lint(exit, 'oom 2\noom_kill 2\n', 'oom 3\noom_kill 3\n');
    assert.equal(got.status, 1, got.out);
    assert.deepEqual(got.lines.slice(0, 2), OUT_OF_MEMORY('lint'));
    assert.deepEqual([lastRecord(dir).state, lastRecord(dir).oom_killed], ['red', true]);
  }
  // A command that the limit stops after a process of it ran out of memory.
  const slow = lint(0, 'oom_kill 0\n', 'oom_kill 1\n', { env: { FAKE_WAIT: '1' }, minuteMs: 50 });
  assert.deepEqual(slow.lines.slice(0, 2), OUT_OF_MEMORY('lint'));
  assert.deepEqual([lastRecord(dir).timed_out, lastRecord(dir).oom_killed], [true, true]);
  // No rise, no file before the command, no file at all, and no count: as with no such file.
  for (const [before, after] of [['oom 2\noom_kill 2\n', 'oom 3\noom_kill 2\noom_group_kill 1\n'],
    [null, 'oom_kill 1\n'], [null, ''], ['oom 0\n', 'oom 1\n']]) {
    const green = lint(0, before, after);
    assert.equal(green.status, 0, green.out);
    assert.match(green.lines.at(-1), /: green\.$/);
    assert.equal(Object.hasOwn(lastRecord(dir), 'oom_killed'), false);
    const red = lint(2, before, after);
    assert.equal(red.lines[0], 'Fix what the lint command reports, then run lint again.');
  }
});

test('run targeted: a run that ran out of memory gives no result of the tests', () => {
  const dir = checkout();
  const targeted = (options) => call(dir, ['run', 'targeted', 'tests/a.test.js'], options);
  // The Result file is green and the command exits 0.
  const first = targeted(short());
  assert.equal(first.status, 1, first.out);
  assert.deepEqual(first.lines.slice(0, 2), OUT_OF_MEMORY('targeted'));
  assert.match(first.lines.at(-1), /: red\.$/);
  assert.deepEqual([lastRecord(dir).oom_killed, lastRecord(dir).exit, lastRecord(dir).counts],
    [true, 0, null]);
  // A failed test that runs out of memory when it runs alone did not fail again.
  write(dir, 'tests/b.test.js', "throw new Error('b');\n");
  write(dir, 'src/a.js', 'exports.add = (a, b) => a - b;\n');
  const again = call(dir, ['run', 'targeted', 'tests/a.test.js', 'tests/b.test.js'], short(2));
  assert.equal(again.status, 1, again.out);
  assert.deepEqual(again.lines.slice(0, 4), ['Fix the code or the test of each failed test, then ' +
    'run targeted again.', '  2 of 2 tests failed.', ...OUT_OF_MEMORY('targeted')]);
  assert.doesNotMatch(again.out, /failed again/);
  assert.deepEqual([lastRecord(dir).oom_killed, lastRecord(dir).logs.length], [true, 2]);
  // Two rows: the first is green, and the second ran out of memory.
  const two = tools([UNIT, targetedRow('e2e', 'e2e/**', 'node tool/runner.js {path}')
    .replace('out/e2e.xml', 'out/junit.xml')]);
  const rows = call(two, ['run', 'targeted', 'tests/a.test.js', 'e2e/a.spec.js'], short());
  assert.equal(rows.status, 1, rows.out);
  assert.deepEqual(rows.lines.slice(0, 2), OUT_OF_MEMORY('targeted'));
  assert.deepEqual([lastRecord(two).oom_killed, lastRecord(two).groups.map((one) => one.state)],
    [true, ['green', 'red']]);
});

test('run targeted: a run on the start commit that ran out of memory gives no answer on a skip', () => {
  // Catches: "Remove each skip" for a skip that may be old, when only the memory was short.
  const old = { 'a.js': ['pass one', 'skip two'] };
  const repo = skipRepo(old);
  const { env, memoryEvents } = short(2);
  const got = repo.run(['tests/a.js'], { env, memoryEvents });
  assert.deepEqual([got.status, got.ran.length], [1, 2], got.out);
  assert.deepEqual(got.lines.slice(0, 2), OUT_OF_MEMORY('targeted'));
  // A step of Build can explain the skip, and its record has the cause.
  const step = building(skipRepo(old));
  const more = short(2);
  const named = step.run(['tests/a.js'], more);
  assert.deepEqual(named.lines.slice(0, 3), UNCOMPARED(1, ['tests/a.js']), named.out);
  const [start] = lastRecord(step.dir).start_skips;
  assert.deepEqual([start.skipped, start.oom_killed], [null, true]);
});

test('run locked: a check that ran out of memory is red for it, and has no second result', () => {
  const lines = ['Make the code that the locked check of ac-1 runs use less memory, or report to ' +
    'a member.', '  The locked check of ac-1 ran out of memory, and the system ended one of ' +
    'its processes.'];
  const dir = lockedCheckout();
  const got = call(dir, ['run', 'locked', 'ac-1'], short());
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), lines);
  const [check] = lastRecord(dir).checks;
  assert.deepEqual([check.state, check.exit, check.oom_killed, check.counts],
    ['red', 0, true, null]);
  // Catches: a second run that counts as red, which is a difference from the green first run.
  const { dir: again } = againCheckout();
  commitFiles(again, 'plant', { 'checks/runner-settings': 'pass\n' });
  const second = twice(again, short());
  assert.equal(second.status, 1, second.out);
  assert.deepEqual(second.lines.slice(0, 2), lines);
  assert.match(second.lines.at(-1), /: 0 same, 0 different, 1 with no result\.$/);
  assert.equal(lastRecord(again).checks[0].oom_killed, true);
  // Catches: "Put back <file>" when the first run was red only for memory, and the second is
  // green.
  const { dir: first } = againCheckout();
  commitFiles(first, 'fix', { 'src/login.js': 'exports.ok = true;\n', 'checks/notes': 'x\n' });
  const red = call(first, ['run', 'locked'], short());
  assert.deepEqual([red.status, ...red.lines.slice(0, 2)], [1, ...lines], red.out);
  const green = call(first, ['run', 'locked', '--second-run']);
  assert.equal(green.status, 1, green.out);
  assert.deepEqual(green.lines.slice(0, 2), lines);
  assert.doesNotMatch(green.out, /Put back/);
  assert.match(green.lines.at(-1), /: 0 same, 0 different, 1 with no result\.$/);
  assert.equal(lastRecord(first).checks[0].state, 'green');
});

test('probe: a run that ran out of memory proves nothing', () => {
  // Catches: a planted fault that counts as caught because the run with it ran out of memory.
  const dir = checkout();
  const file = '.qory/artifacts/p.patch';
  const probe = (options) => call(dir, ['probe', file, 'targeted', 'tests/a.test.js'], options);
  for (const sum of ['b + a', 'a - b']) {
    write(dir, file, PATCH('exports.add = (a, b) => a + b;', `exports.add = (a, b) => ${sum};`));
    const got = probe(short(2));
    assert.equal(got.status, 4, got.out);
    assert.deepEqual(got.lines.slice(0, 2), OUT_OF_MEMORY('targeted'));
    const record = lastRecord(dir);
    assert.deepEqual([record.before, record.after, record.oom_killed, record.state],
      ['green', 'red', true, 'no proof']);
  }
  const first = probe(short(1));
  assert.equal(first.status, 4, first.out);
  assert.deepEqual(first.lines.slice(2, 4).map((line) => line.trim()),
    OUT_OF_MEMORY('targeted').map((line) => line.trim()));
  assert.deepEqual([lastRecord(dir).before, lastRecord(dir).state], ['red', 'no proof']);
});

test('run targeted: an install that ran out of memory stops the call with its cause', () => {
  const dir = checkout();
  const home = fs.mkdtempSync(path.join(tmp, 'install-memory-'));
  const plugin = composed.runHome(home, { install: 'node tool/runner.js' });
  const { env, memoryEvents } = short();
  const got = call(dir, ['run', 'targeted', '--inputs', path.join(home, 'inputs.json')], { plugin,
    memoryEvents, env: { ...env, HOME: home, QORY_RUN_ID: 'run_1' } });
  assert.equal(got.status, 3, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Report to a member that the install command of ' +
    'qory.yaml failed, so no check ran.', '  It ran out of memory, and the system ended one of ' +
    'its processes.']);
  assert.equal(lastRecord(dir).install[0].oom_killed, true);
});

// NAMES writes the names of its environment, one per line, to the file FAKE_NAMES.
const NAMES = "require('fs').writeFileSync(process.env.FAKE_NAMES, " +
  "Object.keys(process.env).sort().join('\\n'));\n";

test('agent-variables.json: each runtime lists names of variables, each name once', () => {
  const data = JSON.parse(fs.readFileSync(path.join(SKILL, 'agent-variables.json'), 'utf8'));
  const names = Object.values(data).flat();
  assert.ok(Object.values(data).every((list) => Array.isArray(list) && list.length));
  assert.ok(names.every((name) => /^[A-Z][A-Z0-9_]*$/.test(name)), names.join(' '));
  assert.equal(new Set(names).size, names.length);
  assert.ok(['AI_AGENT', 'CLAUDECODE', 'CLAUDE_CODE'].every((name) => names.includes(name)));
});

test('run, run targeted, run locked and probe: a check runs without the variables that mark ' +
  'an agent, and with every other variable', () => {
  const agent = Object.values(JSON.parse(fs.readFileSync(path.join(SKILL,
    'agent-variables.json'), 'utf8'))).flat();
  // A name that starts with a listed name is another variable.
  const kept = { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', GEMINI_CLI_HOME: '/tmp', KEEP: 'yes' };
  const file = path.join(tmp, `names-${count}`);
  const env = { ...Object.fromEntries(agent.map((name) => [name, '1'])), ...kept,
    FAKE_NAMES: file };
  const dir = lockedCheckout();
  const inputs = inputsFile(commandsIn({ lint: 'node tool/names.js' }));
  write(dir, 'tool/names.js', NAMES);
  // The code under test writes the names in each run of a test that imports it.
  write(dir, 'src/a.js', `${NAMES}exports.add = (a, b) => a + b;\n`);
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'names');
  // A fault on line 2 of src/a.js, which the test of src/a.js catches.
  write(dir, '.qory/artifacts/p.patch', ['diff --git a/src/a.js b/src/a.js', '--- a/src/a.js',
    '+++ b/src/a.js', '@@ -2 +2 @@', '-exports.add = (a, b) => a + b;',
    '+exports.add = (a, b) => a - b;', ''].join('\n'));
  for (const argv of [['run', 'lint', '--inputs', inputs], ['run', 'targeted'], ['run', 'locked'],
    ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']]) {
    fs.rmSync(file, { force: true });
    const got = call(dir, argv, { env });
    assert.equal(got.status, 0, got.out);
    const seen = fs.readFileSync(file, 'utf8').split('\n');
    assert.deepEqual(agent.filter((name) => seen.includes(name)), [], argv.join(' '));
    assert.deepEqual(Object.keys(kept).filter((name) => !seen.includes(name)), [], argv.join(' '));
  }
});

test('run: a command that exits 1 is red even with a result file of passed tests', () => {
  const dir = lockedCheckout();
  const targeted = call(dir, ['run', 'targeted'], { env: { FAKE_MODE: 'exit' } });
  assert.equal(targeted.status, 0, targeted.out);
  assert.deepEqual([lastRecord(dir).exit, lastRecord(dir).counts], [1, { tests: 4, failed: 0, skipped: 0 }]);
  assert.deepEqual(targeted.lines.slice(0, 2), ['Find why the targeted command exited 1, then run it again.',
    '  The result file has no failed test.']);
  const locked = call(dir, ['run', 'locked', 'ac-1'], { env: { FAKE_MODE: 'exit' } });
  assert.equal(locked.status, 0, locked.out);
  assert.deepEqual(locked.lines.slice(0, 2), ['Find why the locked check of ac-1 exited 1, then run locked again.',
    '  The result file has no failed test, and a check that exits other than 0 is red.']);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.state, one.exit, one.counts.tests]), [['red', 1, 1]]);
});

test('probe: a link to the second path of a folder of the checkout stops it', { skip: !fs.existsSync('/System/Volumes/Data/private') }, () => {
  const dir = checkout();
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  // On macOS, /System/Volumes/Data<path> is a second path of each folder of the data volume,
  // and its real path keeps that path.
  fs.symlinkSync(`/System/Volumes/Data${dir}/src/a.js`, path.join(dir, 'lib-data'));
  commitAll(dir, 'second path');
  const got = call(dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
  assert.equal(got.status, 3, got.out);
  assert.equal(got.lines[0], 'Make the link "lib-data" relative, inside the checkout, then probe again.');
});

test('probe: in a worktree, a link into its git folder in the main repository or into the common folder stops it', () => {
  const main = checkout();
  const name = `wt${count}`;
  const tree = path.join(tmp, name);
  sh(main, 'worktree', 'add', '-q', '-b', name, tree);
  fs.cpSync(path.join(main, '.qory'), path.join(tree, '.qory'), { recursive: true });
  write(tree, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;', 'exports.add = (a, b) => a - b;'));
  for (const [link, target] of [['lib-worktree', path.join(main, '.git/worktrees', name, 'HEAD')],
    ['lib-common', path.join(main, '.git/config')]]) {
    fs.symlinkSync(target, path.join(tree, link));
    commitAll(tree, link);
    const got = call(tree, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js']);
    assert.equal(got.status, 3, `${link}: ${got.out}`);
    assert.equal(got.lines[0], `Make the link "${link}" relative, inside the checkout, then probe again.`);
    sh(tree, 'rm', '-q', link);
    commitAll(tree, `no ${link}`);
  }
});

test('run locked: a bad file of --inputs exits 3', () => {
  const dir = lockedCheckout();
  for (const inputs of [path.join(tmp, 'none', 'inputs.json'), inputsFile('{'), inputsFile({}),
    inputsFile(ofInputs({ targeted_checks: 0 }))]) {
    const got = call(dir, ['run', 'locked', '--inputs', inputs]);
    assert.equal(got.status, 3, `${inputs}: ${got.out}`);
  }
});

// inRun returns the options of a call of run locked in a run: QORY_RUN_ID set, and
// QORY_HARNESS_HOME a new folder whose inputs.json has text, unless text is null. The call is
// in a run when text has qory.run_id, as qory writes it. A qory first
// on PATH exits 1, so that a call that passes the tests of the inputs stops at the pull of
// the lock and reaches no qory of the machine.
function inRun(text) {
  files += 1;
  const home = path.join(tmp, `run-home-${files}`);
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'qory'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  if (text !== null) fs.writeFileSync(path.join(home, 'inputs.json'), text);
  return { home, env: { QORY_RUN_ID: 'run_1', QORY_HARNESS_HOME: home,
    PATH: `${bin}${path.delimiter}${process.env.PATH}` } };
}

// PULL returns the first line of a call of run locked, with again its flag --second-run or
// none, in a run that read its inputs and stopped at the pull of the lock.
const PULL = (again) => 'Run `qory artifact pull acceptance-lock`, then run locked ' +
  `${again.length ? '--second-run ' : ''}again.`;
const HOME_FIX = 'Run run locked in a run that Qory Apiary dispatched: this run has no inputs ' +
  'from Qory Apiary.';

test('run locked in a run: a forged start_commits of --inputs exits 3', () => {
  // Catches: the start of the run read from --inputs, a file that the agent chooses.
  const dir = lockedCheckout();
  const good = inputsFile({ qory: { run_id: 'run_1', harness_extensions: {} } });
  const run = inRun(fs.readFileSync(good));
  const forged = inputsFile({ qory: { harness_extensions: {},
    start_commits: [{ path: dir, commit: 'f'.repeat(40) }] } });
  for (const again of [[], ['--second-run']]) {
    const got = call(dir, ['run', 'locked', ...again, '--inputs', forged], run);
    assert.equal(got.status, 3, got.out);
    assert.deepEqual(got.lines.slice(0, 1), ['Leave out --inputs, or give it ' +
      '$QORY_HARNESS_HOME/inputs.json or a file with its bytes.']);
    assert.ok(got.lines[1].endsWith('inputs.json" is another file with other bytes, so the ' +
      'start of the run in it counts for nothing.'), got.lines[1]);
    // The home copy, a file with its bytes and no --inputs pass the test and reach the pull.
    const copy = path.join(run.home, 'inputs.json');
    for (const inputs of [[], ['--inputs', good], ['--inputs', copy]]) {
      const passed = call(dir, ['run', 'locked', ...again, ...inputs], run);
      assert.equal(passed.status, 3, passed.out);
      assert.equal(passed.lines[0], PULL(again), inputs.join(' '));
    }
  }
  // The run is qory.run_id of the home: with no QORY_RUN_ID the forged file still stops, and
  // with QORY_RUN_ID and a home with no run_id run locked exits 3 with the fix to restore it.
  const unset = { ...run, env: { ...run.env, QORY_RUN_ID: '' } };
  assert.equal(call(dir, ['run', 'locked', '--inputs', forged], unset).lines[0],
    'Leave out --inputs, or give it $QORY_HARNESS_HOME/inputs.json or a file with its bytes.');
  const plain = inRun(JSON.stringify({ qory: { harness_extensions: {} } }));
  const faulty = call(dir, ['run', 'locked', '--inputs', forged], plain);
  assert.equal(faulty.status, 3, faulty.out);
  assert.deepEqual(faulty.lines.slice(0, 2), ['Restore $QORY_HARNESS_HOME/inputs.json as qory ' +
    'wrote it, then run locked again.', '  inputs.json has no member qory.run_id, which qory ' +
    'writes, so the start of the run is unknown.']);
});

test('run locked in a run: a failed pull of the lock version names run locked', () => {
  // Catches: the pull of the version that counts, after the pull of index.json, with the
  // line of another verb.
  const dir = lockedCheckout();
  const run = verifyRun(dir, { steps: false, review: false });
  fs.writeFileSync(path.join(run.home, 'bin', 'qory'), '#!/bin/sh\n' +
    `[ "$4" = --version ] && exit 1\necho '${path.join(dir, '.qory/artifacts')}'\n`,
  { mode: 0o755 });
  for (const again of [[], ['--second-run']]) {
    const got = call(dir, ['run', 'locked', ...again], run);
    assert.equal(got.status, 3, got.out);
    assert.deepEqual(got.lines.slice(0, 2), ['Run `qory artifact pull acceptance-lock ' +
      `--version 1\`, then run locked ${again.length ? '--second-run ' : ''}again.`,
    '  The pull exited with 1.']);
  }
});

test('run locked in a run: an empty start_artifacts takes only the artifact folder of the session',
  () => {
    // Catches: an --artifacts of another folder taken when qory.start_artifacts is empty.
    const dir = lockedCheckout();
    const run = inRun(JSON.stringify({ qory: { run_id: 'run_1', harness_extensions: {},
      start_commits: [{ path: dir, commit: sh(dir, 'rev-parse', 'HEAD') }],
      start_artifacts: '' } }));
    const forged = path.join(tmp, `forged-${files}`);
    fs.cpSync(path.join(dir, '.qory/artifacts'), forged, { recursive: true });
    for (const again of [[], ['--second-run']]) {
      const got = call(dir, ['run', 'locked', ...again, '--artifacts', forged], run);
      assert.equal(got.status, 3, got.out);
      assert.deepEqual(got.lines.slice(0, 1),
        ['Leave out --artifacts, or give it the artifact folder of the session.']);
      assert.match(got.lines[1],
        /^ {2}qory\.start_artifacts in inputs\.json is empty, and ".*" is another folder\.$/);
      for (const artifacts of [[], ['--artifacts', '.qory/artifacts']]) {
        const passed = call(dir, ['run', 'locked', ...again, ...artifacts], run);
        assert.equal(passed.status, 3, passed.out);
        assert.equal(passed.lines[0], PULL(again), artifacts.join(' '));
      }
    }
  });

test('run locked: an inputs.json in the harness home that cannot be read exits 3', () => {
  // Catches: a call that reads --inputs, or no inputs, when the home copy is a link or no
  // regular file; and a call with no home, or no home copy, that stops as in a run though
  // only QORY_RUN_ID says so.
  const dir = lockedCheckout();
  const good = inputsFile({ qory: { harness_extensions: {} } });
  const linked = inRun(null);
  fs.symlinkSync(good, path.join(linked.home, 'inputs.json'));
  const folder = inRun(null);
  fs.mkdirSync(path.join(folder.home, 'inputs.json'));
  // The reader of the run's lists reads the file first, and stops with its fix.
  for (const [run, cause] of [[linked, 'is a link'], [folder, 'is no regular file']]) {
    for (const args of [[], ['--second-run'], ['--inputs', good]]) {
      const got = call(dir, ['run', 'locked', ...args], run);
      assert.equal(got.status, 3, got.out);
      assert.deepEqual(got.lines.slice(0, 2), ['Start the run again with qory, which writes ' +
        'inputs.json: the run\'s lists cannot be read.',
      `  $QORY_HARNESS_HOME/inputs.json ${cause}.`], `${cause} ${args.join(' ')}`);
    }
  }
  // A start from a home with no inputs.json is no run, whatever QORY_RUN_ID is: run locked
  // reads --inputs, as outside a run. A start from a plugin folder in no home that qory
  // composed exits 3 with its fix, whatever QORY_HARNESS_HOME names.
  const named = inRun(JSON.stringify({ qory: { run_id: 'run_1', harness_extensions: {},
    start_commits: [], start_artifacts: '' } }));
  const missing = inRun(null);
  const read = call(dir, ['run', 'locked', '--inputs', good], missing);
  assert.notEqual(read.lines[0], HOME_FIX, read.out);
  for (const run of [{ ...named, plugin: NO_HOME },
    { env: { ...missing.env, QORY_HARNESS_HOME: 'home' }, plugin: NO_HOME }]) {
    const got = call(dir, ['run', 'locked', '--inputs', good], run);
    assert.equal(got.status, 3, got.out);
    assert.equal(got.lines[0], 'Run run locked in a session that qory launched: this ' +
      'checks.cjs is in no harness home.');
  }
  // Outside a run, run locked reads --inputs, as before.
  assert.equal(call(dir, ['run', 'locked', '--inputs', good]).status, 0);
  // The CHANGELOG names the qory that the harness needs, with the line that a run on an older
  // qory stops with.
  const unreleased = fs.readFileSync(path.join(__dirname, '../CHANGELOG.md'), 'utf8')
    .split('\n## [')[1].replace(/\s+/g, ' ');
  assert.ok(unreleased.includes('The harness needs a qory that writes ' +
    `\`$QORY_HARNESS_HOME/inputs.json\`. In a run on an older qory, \`run locked\` and \`lock\` ` +
    `stop with "${HOME_FIX}"`), 'CHANGELOG');
});

test('homeStart: reads the home copy once, and parses the bytes that it compared', () => {
  // Catches: a second read of inputs.json of the home after the compare, which reads
  // other bytes when the file changes between the two reads.
  const { LIBRARY } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const starts = require(path.join(SKILL, 'lib/start.cjs'))(LIBRARY);
  const dir = checkout();
  const commit = sh(dir, 'rev-parse', 'HEAD');
  const run = inRun(JSON.stringify({ qory: { run_id: 'run_1', harness_extensions: {},
    start_commits: [{ path: dir, commit }], start_artifacts: '' } }));
  const file = path.join(run.home, 'inputs.json');
  // As in a verb, runId has read the file through the reader of the lists before homeStart,
  // so the check of the file in homeStart reads it no more.
  assert.equal(runLists.homeProblem(bound(run.env, run.home)), null);
  const reads = [];
  const read = fs.readFileSync;
  fs.readFileSync = function counted(one, ...rest) {
    if (String(one) === file) reads.push(one);
    return read.call(this, one, ...rest);
  };
  let got;
  try {
    got = starts.homeStart({ cwd: dir, env: run.env, plugin: composed.compose(run.home) }, file,
      undefined);
  } finally {
    fs.readFileSync = read;
  }
  assert.equal(reads.length, 1);
  assert.deepEqual(got.start, { commits: [{ path: dir, commit }], artifacts: null, review: null,
    track: null, branched: true, branchBase: null, merge: null, source: false, named: false,
    workflow: null });
});

test('run locked: a start from a subfolder exits 3 with a line that names run locked', () => {
  const dir = lockedCheckout();
  const got = call(dir, ['run', 'locked'], { cwd: path.join(dir, 'tests'),
    artifacts: [path.join(dir, '.qory/artifacts')] });
  assert.equal(got.status, 3, got.out);
  assert.equal(got.lines[0], "Start run locked from the repository's top folder: the working " +
    'folder is not that folder.');
  // The output cuts a line after 200 characters, and the length of the paths depends on
  // TMPDIR: the whole second line is the one of the type, and the output starts with it.
  const sub = path.join(dir, 'tests');
  assert.ok(got.lines[1].startsWith('  The top folder is '), got.out);
  const { LIBRARY } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const { plainLine } = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/base.cjs'));
  const type = require(path.join(SKILL, 'workflow-checks.cjs'))(LIBRARY).types
    .find((one) => one.type === 'acceptance-lock');
  // The verb passes the real path of the working folder to the type.
  const line = type.lock.folder(fs.realpathSync(sub), process.env, 'run locked')[1];
  assert.ok(line.endsWith(`, and run locked ran in ${fs.realpathSync(sub)}.`), line);
  assert.equal(got.lines[1], `  ${plainLine(line)}`);
});

// ---- run locked --second-run -------------------------------------------------------------

// The locked check of the second run: it passes when src/login.js is fixed, and also when a
// file planted beside it, checks/runner-settings, exists or the fixture checks/fixture is gone.
// Such a file changes the result of the check with no change to the code under test.
const LOGIN_CHECK = [
  "const fs = require('fs');",
  "const path = require('path');",
  "const near = (name) => fs.existsSync(path.join(__dirname, name));",
  "if (!near('runner-settings') && near('fixture') && require('../src/login.js').ok !== true) {",
  "  throw new Error('login');",
  '}', ''].join('\n');

// againCheckout returns a checkout whose lock commit has the check checks/login.test.js of
// ac-1, its fixture and the code under test src/login.js, which fails the check, and
// more, files by path. The lock has the check, with the lock commit as its commit, and
// records build-plan version buildPlan, none when it is null. keep is put_back.keep of the
// step manifest of the lock, and no step manifest when it is undefined.
function againCheckout({ plan, more = {}, checks, buildPlan = 1, keep, install } = {}) {
  const dir = checkout(plan);
  const commit = commitFiles(dir, 'checks', { 'src/login.js': 'exports.ok = false;\n',
    'checks/login.test.js': LOGIN_CHECK, 'checks/fixture': 'x\n', ...more });
  lockOf(dir, [{ commit, buildPlan, keep, install, checks: checks || [{ criterion: 'ac-1',
    path: 'checks/login.test.js', command: 'node tool/runner.js checks/login.test.js' }] }]);
  return { dir, commit };
}

// folders returns the repositories of the last second run in dir, as layout returned them.
const folders = (dir) => laidOut.get(fs.realpathSync(dir));

// copies returns the temporary folders of the second run that exist.
const copies = () => fs.readdirSync(temporary)
  .filter((name) => name.startsWith('qory-second-run-'));

// twice runs run locked and then run locked --second-run in dir, and returns the second call.
function twice(dir, { first = 0, env = {}, inputs = [], minuteMs, memoryEvents } = {}) {
  const one = call(dir, ['run', 'locked', ...inputs]);
  assert.equal(one.status, first, one.out);
  return call(dir, ['run', 'locked', '--second-run', ...inputs], { env, minuteMs,
    memoryEvents });
}

// moveLock sets the commit of acceptance-lock version 1 of dir, and the base of its put-back,
// to commit, as after a first run whose lock then lost its commit.
function moveLock(dir, commit) {
  const file = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
  lock.commit = commit;
  lock.step_manifest.put_back.base = [{ commit }];
  fs.writeFileSync(file, JSON.stringify(lock));
}

test('run locked --second-run: a planted file that turns the check green is the finding', () => {
  // Catches: no file put back, which leaves the planted file in the copy.
  const { dir, commit } = againCheckout();
  commitFiles(dir, 'plant', { 'checks/runner-settings': 'pass\n' });
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines.slice(0, 2), [
    'Put back checks/runner-settings: it changes the result of locked check ac-1.',
    `  Locked check ac-1 is green on ${sh(dir, 'rev-parse', 'HEAD').slice(0, 12)} and red with ` +
    'each file beside the checks as on its base commit, where a file that the base lacks is ' +
    'removed.']);
  assert.match(got.lines.at(-1),
    /^Ran 1 locked check again on [0-9a-f]{12} with 1 file put back: 0 same, 1 different\.$/);
  const record = lastRecord(dir);
  assert.deepEqual([record.second_run, record.first, record.put_back, record.checks[0].state],
    [true, records(dir).at(-2).id, ['checks/runner-settings'], 'red']);
  const [repo] = folders(dir);
  assert.deepEqual([repo.base, repo.checkFolders, repo.above, repo.files], [commit,
    ['checks/'], [''], [{ path: 'checks/runner-settings', status: 'A', where: 'check',
      checks: ['checks/'], binary: false, put_back: true }]]);
  // The checkout keeps the planted file: the copy alone lacks it.
  assert.ok(fs.existsSync(path.join(dir, 'checks/runner-settings')));
});

test('run locked --second-run: a deleted fixture is put back, and changes the result', () => {
  // Catches: only added and changed files put back.
  const { dir } = againCheckout();
  sh(dir, 'rm', '-q', 'checks/fixture');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'drop');
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.equal(got.lines[0],
    'Put back checks/fixture: it changes the result of locked check ac-1.');
  assert.equal(folders(dir)[0].files[0].status, 'D');
});

test('run locked --second-run: a link that replaces a folder of a check folder puts back its files',
  () => {
    // Catches: a path in a check folder by its real path only, which leaves out the deleted
    // fixtures below the link, as the link leads out of the check folder.
    const check = ["const fs = require('fs');", "const path = require('path');",
      "if (fs.existsSync(path.join(__dirname, 'cases', 'case.txt'))) throw new Error('case');",
      ''].join('\n');
    const { dir } = againCheckout({ more: { 'tests/acc/login.test.js': check,
      'tests/acc/cases/case.txt': 'x\n', 'elsewhere/other.txt': 'y\n' },
    checks: [{ criterion: 'ac-1', path: 'tests/acc/login.test.js',
      command: 'node tool/runner.js tests/acc/login.test.js' }] });
    sh(dir, 'rm', '-q', '-r', 'tests/acc/cases');
    fs.symlinkSync('../../elsewhere', path.join(dir, 'tests/acc/cases'));
    commitAll(dir, 'link');
    const got = twice(dir);
    assert.equal(got.status, 0, got.out);
    assert.equal(got.lines[0], 'Put back tests/acc/cases and 1 more file: they change the ' +
      'result of locked check ac-1.');
    assert.deepEqual(folders(dir)[0].files.map((one) => [one.path, one.status, one.put_back]),
      [['tests/acc/cases', 'A', true], ['tests/acc/cases/case.txt', 'D', true]]);
  });

test('run locked --second-run: a check folder that the change replaces by a link stops it', () => {
  // Catches: a locked file read through a link that leads out of the check folder. lock
  // --verify, run locked and the second run read each part of a locked path without
  // following a link, so each stops at the link before any check runs.
  const { dir } = againCheckout();
  fs.mkdirSync(path.join(dir, 'elsewhere'));
  for (const name of ['login.test.js', 'fixture', 'runner-settings']) {
    const from = path.join(dir, 'checks', name);
    fs.writeFileSync(path.join(dir, 'elsewhere', name), fs.existsSync(from)
      ? fs.readFileSync(from) : 'pass\n');
  }
  sh(dir, 'rm', '-q', '-r', 'checks');
  fs.symlinkSync('elsewhere', path.join(dir, 'checks'));
  commitAll(dir, 'link');
  const line = 'Replace the link in "checks/login.test.js" with the file it points to.';
  const verify = call(dir, ['lock', '--verify']);
  assert.equal(verify.status, 1, verify.out);
  assert.equal(verify.lines[0], line);
  const one = call(dir, ['run', 'locked']);
  assert.equal(one.status, 1, one.out);
  assert.equal(one.lines[0], line);
  const got = call(dir, ['run', 'locked', '--second-run']);
  assert.equal(got.status, 1, got.out);
  assert.equal(got.lines[0], line);
  assert.equal(lastRecord(dir).checks, undefined);
  assert.equal(folders(dir), undefined);
  assert.deepEqual(copies(), []);
});

test('run locked --second-run: a fix of the code under test runs no check again', () => {
  // Catches: the whole tree put back, which puts back src/login.js and makes the check red.
  // Catches also: a run that always starts, which writes a log of the check.
  const { dir, commit } = againCheckout();
  commitFiles(dir, 'fix', { 'src/login.js': 'exports.ok = true;\n' });
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.equal(got.lines.at(-1), `Ran no locked check again on ${sh(dir, 'rev-parse', 'HEAD')
    .slice(0, 12)}: no file beside the checks differs from ${commit.slice(0, 12)}.`);
  const record = lastRecord(dir);
  assert.deepEqual(record.checks.map((one) => [one.criterion, one.ran]), [['ac-1', false]]);
  const logs = fs.readdirSync(path.join(dir, '.qory/artifacts/.reports/runs'))
    .filter((name) => name.startsWith(record.id) && name.endsWith('.log'));
  assert.deepEqual(logs, []);
  assert.deepEqual(folders(dir)[0].files, []);
  assert.deepEqual(copies(), []);
});

test('run locked --second-run: a folder above lists the files directly in it, and puts none back',
  () => {
  // Catches: a folder above put back, and a folder above read with its subfolders.
  const { dir } = againCheckout({ more: { 'checks/login/deep.test.js': LOGIN_CHECK },
    checks: [{ criterion: 'ac-1', path: 'checks/login/deep.test.js',
      command: 'node tool/runner.js checks/login/deep.test.js' }] });
  commitFiles(dir, 'change', { 'checks/runner-settings': 'pass\n', 'README.md': 'x\n',
    'other/deep.txt': 'x\n', 'checks/login/settings': 'x\n' });
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  const [repo] = folders(dir);
  assert.deepEqual([repo.checkFolders, repo.above], [['checks/login/'], ['', 'checks/']]);
  assert.deepEqual(repo.files.map((one) => [one.path, one.where, one.put_back]), [
    ['README.md', 'above', false], ['checks/login/settings', 'check', true],
    ['checks/runner-settings', 'above', false]]);
});

test('run locked --second-run: the copy has the ignored files outside the check folders', () => {
  // Catches: tracked files alone copied, which leaves out the installed dependency.
  const { dir } = againCheckout({ more: { '.gitignore': '.qory/\nvendor/\n',
    'checks/login.test.js': `require('../vendor/dep.js');\n${LOGIN_CHECK}` } });
  write(dir, 'vendor/dep.js', 'module.exports = 1;\n');
  commitFiles(dir, 'fix', { 'src/login.js': 'exports.ok = true;\n', 'checks/notes.txt': 'x\n' });
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /with 1 file put back: 1 same, 0 different\.$/);
});

test('run locked --second-run: an ignored file planted in a check folder is not copied', () => {
  // Catches: the untracked files of a check folder copied, or not counted as put back.
  const { dir } = againCheckout({ more: { '.gitignore': '.qory/\nrunner-settings\n' } });
  write(dir, 'checks/runner-settings', 'pass\n');
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.equal(got.lines[0], 'Put back checks/runner-settings: it changes the result of locked ' +
    'check ac-1.');
  assert.deepEqual(folders(dir)[0].files, [{ path: 'checks/runner-settings',
    status: 'untracked', where: 'check', checks: ['checks/'], binary: false, put_back: true }]);
});

test('run locked --second-run: a time-out gives no result, and no difference', () => {
  // Catches: a time-out counted as red, which is a difference from the green first run.
  const { dir } = againCheckout();
  commitFiles(dir, 'plant', { 'checks/runner-settings': 'pass\n' });
  const got = twice(dir, { env: { FAKE_MODE: 'sleep' }, minuteMs: 300 });
  assert.equal(got.status, 1, got.out);
  assert.match(got.lines.at(-1), /with 1 file put back: 0 same, 0 different, 1 with no result\.$/);
  assert.equal(lastRecord(dir).checks[0].timed_out, true);
});

test('run locked --second-run: a lock commit that the checkout lacks runs no check again', () => {
  // Catches: a fallback to HEAD as the base.
  const dir = checkout();
  commitFiles(dir, 'checks', { 'src/login.js': 'exports.ok = true;\n',
    'checks/login.test.js': LOGIN_CHECK, 'checks/fixture': 'x\n' });
  lockOf(dir, [{ checks: [{ criterion: 'ac-1', path: 'checks/login.test.js',
    command: 'node tool/runner.js checks/login.test.js' }] }]);
  // The first run counts a lock whose commit the checkout lacks as none, so the commit goes
  // after it.
  assert.equal(call(dir, ['run', 'locked']).status, 0);
  moveLock(dir, 'b'.repeat(40));
  const got = call(dir, ['run', 'locked', '--second-run']);
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Restore commit bbbbbbbbbbbb of the lock in the ' +
    'checkout, then run locked --second-run again.', '  The checkout has no commit ' +
    'bbbbbbbbbbbb of the lock, so no check ran a second time.']);
  const record = lastRecord(dir);
  assert.equal(record.not_run, 'The checkout has no commit bbbbbbbbbbbb of the lock, so no ' +
    'check ran a second time.');
  assert.equal(folders(dir)[0].problem[1], record.not_run);
});

test('run locked --second-run: each record has the bases that it read', () => {
  // Catches: a record of the second run without the bases, which matrix computes again.
  const { dir, commit } = againCheckout();
  commitFiles(dir, 'plant', { 'checks/runner-settings': 'pass\n' });
  assert.equal(twice(dir).status, 0);
  const record = lastRecord(dir);
  assert.deepEqual([record.bases, 'plan_sha256' in record], [[{ folder: '', commit }], false]);
  // A run that stops before any check runs again has them too, with null for no base.
  const stopped = checkout();
  commitFiles(stopped, 'checks', { 'checks/login.test.js': LOGIN_CHECK,
    'src/login.js': 'exports.ok = true;\n', 'checks/fixture': 'x\n' });
  lockOf(stopped, [{ checks: [{ criterion: 'ac-1', path: 'checks/login.test.js',
    command: 'node tool/runner.js checks/login.test.js' }] }]);
  assert.equal(call(stopped, ['run', 'locked']).status, 0);
  moveLock(stopped, 'b'.repeat(40));
  assert.equal(call(stopped, ['run', 'locked', '--second-run']).status, 1);
  const stop = lastRecord(stopped);
  assert.equal(typeof stop.not_run, 'string');
  assert.deepEqual(stop.bases, [{ folder: '', commit: null }]);
  // The first run has none.
  assert.equal('bases' in records(dir).at(-2), false);
});

test('run locked --second-run: no temporary folder stays after green, red and exit 3', () => {
  // Catches: no finally around the copy.
  const green = againCheckout({ more: { '.gitignore': '.qory/\nvendor/\n' } }).dir;
  commitFiles(green, 'fix', { 'src/login.js': 'exports.ok = true;\n', 'checks/notes.txt': 'x\n' });
  assert.equal(twice(green).status, 0);
  assert.deepEqual(copies(), []);
  const red = againCheckout().dir;
  commitFiles(red, 'plant', { 'checks/runner-settings': 'pass\n' });
  assert.equal(twice(red).status, 0);
  assert.deepEqual(copies(), []);
  // A folder that cannot be read stops the copy.
  write(green, 'vendor/closed/x.js', '\n');
  fs.chmodSync(path.join(green, 'vendor/closed'), 0o000);
  try {
    const got = twice(green);
    assert.equal(got.status, 3, got.out);
    assert.equal(got.lines[0], 'Make the untracked files of the checkout readable, then run ' +
      'locked --second-run again.');
  } finally {
    fs.chmodSync(path.join(green, 'vendor/closed'), 0o755);
  }
  assert.deepEqual(copies(), []);
});

test('run locked --second-run: a binary file in a check folder is the finding, by its blob', () => {
  // Catches: binary files read by the diff, which .gitattributes can turn into text.
  const { dir } = againCheckout({ more: { '.gitattributes': '*.bin diff\n' } });
  commitFiles(dir, 'fix', { 'src/login.js': 'exports.ok = true;\n',
    'checks/cache.bin': Buffer.from([1, 0, 2]).toString('latin1') });
  const got = twice(dir);
  assert.equal(got.status, 1, got.out);
  assert.equal(got.lines[0], 'Remove checks/cache.bin: the review cannot read a ' +
    'binary file beside locked check ac-1.');
  assert.deepEqual(folders(dir)[0].files.map((one) => [one.path, one.binary]),
    [['checks/cache.bin', true]]);
});

test('run locked --second-run: a file that changes how git writes the copy is the finding', () => {
  // Catches: a .gitattributes of the change put back or ignored, whose eol=crlf attribute
  // changes the bytes of the fixture that the copy gets.
  const attribute = 'checks/fixture eol=crlf\n';
  for (const [file, how] of [['.gitattributes', 'commit'], ['checks/.gitattributes', 'commit'],
    ['.gitattributes', 'ignored'],
    ['.gitmodules', 'commit'],
    // Catches: a name compared in its case only, which misses a file that git reads on a file
    // system that folds case.
    ['checks/.GitAttributes', 'commit'], ['.GITMODULES', 'commit']]) {
    const { dir } = againCheckout();
    if (how === 'commit') commitFiles(dir, 'attributes', { [file]: attribute });
    if (how === 'ignored') {
      commitFiles(dir, 'ignore', { '.gitignore': '/.gitattributes\n' });
      write(dir, file, attribute);
    }
    const got = twice(dir);
    assert.equal(got.status, 1, `${file} ${how}: ${got.out}`);
    assert.equal(got.lines[0], `Remove ${file}: it changes how git writes the files beside ` +
      'locked check ac-1.', `${file} ${how}`);
    assert.deepEqual(lastRecord(dir).checks[0].tree_config, [file], `${file} ${how}`);
    const listed = folders(dir)[0].files.find((one) => one.path === file);
    assert.equal(listed.tree_config, true, `${file} ${how}`);
  }
  // A .gitattributes of the lock commit is the base, and no finding.
  const { dir } = againCheckout({ more: { '.gitattributes': attribute } });
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
});

test('run locked --second-run: a .gitattributes in a check folder blocks the check folders below',
  () => {
    // Catches: a .gitattributes of a check folder counted only for the check folders that
    // have it, which leaves out ac-2 in checks/deep/, whose files its attributes reach too.
    for (const how of ['commit', 'ignored']) {
      const { dir } = againCheckout({ more: { 'checks/deep/other.test.js': '\n' },
        checks: [{ criterion: 'ac-1', path: 'checks/login.test.js',
          command: 'node tool/runner.js checks/login.test.js' },
        { criterion: 'ac-2', path: 'checks/deep/other.test.js',
          command: 'node tool/runner.js checks/deep/other.test.js' }] });
      const text = '* -text\n';
      if (how === 'commit') commitFiles(dir, 'attributes', { 'checks/.gitattributes': text });
      if (how === 'ignored') {
        commitFiles(dir, 'ignore', { '.gitignore': '.qory/\n/checks/.gitattributes\n' });
        write(dir, 'checks/.gitattributes', text);
      }
      const got = twice(dir);
      assert.equal(got.status, 1, `${how}: ${got.out}`);
      assert.deepEqual(lastRecord(dir).checks.map((one) => [one.criterion, one.tree_config]),
        [['ac-1', ['checks/.gitattributes']], ['ac-2', ['checks/.gitattributes']]], how);
      assert.ok(got.lines.includes('Remove checks/.gitattributes: it changes how git writes the ' +
        'files beside locked check ac-2.'), `${how}: ${got.out}`);
    }
  });

test('run locked --second-run: a deleted .gitattributes is the finding, with Restore', () => {
  // Catches: a deleted file of isTreeConfig left out, or given the line of an added file.
  const attribute = 'checks/fixture eol=crlf\n';
  for (const file of ['checks/.gitattributes', '.gitattributes']) {
    const { dir } = againCheckout({ more: { [file]: attribute } });
    sh(dir, 'rm', '-q', file);
    commitAll(dir, 'drop');
    const got = twice(dir);
    assert.equal(got.status, 1, `${file}: ${got.out}`);
    assert.equal(got.lines[0], `Restore ${file}: it changes how git writes the files beside ` +
      'locked check ac-1.', file);
    assert.deepEqual([lastRecord(dir).checks[0].tree_config,
      lastRecord(dir).checks[0].tree_config_deleted], [[file], [file]], file);
    const listed = folders(dir)[0].files.find((one) => one.path === file);
    assert.deepEqual([listed.status, listed.tree_config], ['D', true], file);
  }
});

test('run locked --second-run: the copy reads no attributes file of XDG_CONFIG_HOME', () => {
  // Catches: the attributes file of the user's config read in the copy, whose eol=crlf writes
  // the fixture with CRLF and turns the check green there.
  const check = ["const fs = require('fs');", "const path = require('path');",
    "if (!fs.readFileSync(path.join(__dirname, 'fixture'), 'utf8').includes('\\r')) {",
    "  throw new Error('lf');", '}', ''].join('\n');
  const { dir } = againCheckout({ more: { 'checks/login.test.js': check } });
  commitFiles(dir, 'note', { 'checks/note': 'x\n' });
  count += 1;
  const xdg = path.join(tmp, `xdg-${count}`);
  write(xdg, 'git/attributes', '* eol=crlf\n');
  const got = twice(dir, { env: { XDG_CONFIG_HOME: xdg } });
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /with 1 file put back: 1 same, 0 different\.$/);
});

test('run locked --second-run: takes no criterion and runs only beside run locked', () => {
  // Catches: no usage error for a criterion or another kind.
  const { dir } = againCheckout();
  const criterion = call(dir, ['run', 'locked', 'ac-1', '--second-run']);
  assert.equal(criterion.status, 2);
  assert.match(criterion.out + criterion.err,
    /Give run locked --second-run no criterion: it runs every locked check again\./);
  assert.equal(call(dir, ['run', 'targeted', '--second-run']).status, 2);
  assert.equal(call(dir, ['run', 'locked', '--second-run', '--second-run']).status, 2);
  // With no first run, no check runs again.
  const none = call(dir, ['run', 'locked', '--second-run']);
  assert.equal(none.status, 1, none.out);
  assert.equal(none.lines[0], 'Run run locked with no criterion first, then run locked ' +
    '--second-run again.');
});

test('run locked --second-run: a file beside the checks that put_back.keep lists stays', () => {
  // Catches: the exemption of a kept file dropped, which puts back the code under test; and a
  // folder of put_back.keep that keeps no file below it, or keeps a file that only starts
  // with its name, unlike qory.
  const { dir } = againCheckout({ keep: [{ path: 'checks/login.js' }, { path: 'checks/data' }],
    more: { 'checks/login.js': 'exports.ok = false;\n',
      'checks/login.test.js': LOGIN_CHECK.replace('../src/login.js', './login.js') } });
  commitFiles(dir, 'fix', { 'checks/login.js': 'exports.ok = true;\n',
    'checks/notes.txt': 'x\n', 'checks/data/orders.txt': 'x\n', 'checks/data.txt': 'x\n' });
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(folders(dir)[0].files.map((one) => [one.path, one.put_back]),
    [['checks/data.txt', true], ['checks/data/orders.txt', false], ['checks/login.js', false],
      ['checks/notes.txt', true]]);
  assert.match(got.lines.at(-1), /: 1 same, 0 different\.$/);
});

test('run locked --second-run: a file that the build plan names and put_back.keep lacks is put ' +
  'back', () => {
  // Catches: the Files cells read from the build plan, which a Build that pushes a plan after
  // the lock widens.
  const named = PLAN().replace('`src/a.js`, `lib/`', '`src/a.js`, `checks/runner-settings`');
  const { dir } = againCheckout({ plan: named, keep: [] });
  commitFiles(dir, 'plant', { 'checks/runner-settings': 'pass\n' });
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.equal(got.lines[0],
    'Put back checks/runner-settings: it changes the result of locked check ac-1.');
  assert.deepEqual(folders(dir)[0].files.map((one) => [one.path, one.put_back]),
    [['checks/runner-settings', true]]);
});

test('run locked --second-run: a lock with no step manifest keeps no file', () => {
  // Catches: the build plan read when the lock has no step manifest, which keeps
  // checks/login.js.
  const plan = PLAN().replace('`src/a.js`, `lib/`', '`src/a.js`, `checks/login.js`');
  const { dir } = againCheckout({ plan, more: {
    'checks/login.js': 'exports.ok = false;\n',
    'checks/login.test.js': LOGIN_CHECK.replace('../src/login.js', './login.js') } });
  commitFiles(dir, 'fix', { 'checks/login.js': 'exports.ok = true;\n' });
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(folders(dir)[0].files.map((one) => [one.path, one.put_back]),
    [['checks/login.js', true]]);
});

test('run locked --second-run: the top folder is no check folder, also for a check in it', () => {
  // Catches: the top folder counted as a check folder, which puts back the code beside it.
  const { dir } = againCheckout({ more: { 'login.js': 'exports.ok = false;\n',
    'login.test.js': LOGIN_CHECK.replace('../src/login.js', './login.js') },
  checks: [{ criterion: 'ac-1', path: 'login.test.js',
    command: 'node tool/runner.js login.test.js' }] });
  commitFiles(dir, 'fix', { 'login.js': 'exports.ok = true;\n' });
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  const [repo] = folders(dir);
  assert.deepEqual([repo.checkFolders, repo.above], [[], ['']]);
  assert.deepEqual(repo.files.map((one) => [one.path, one.where, one.put_back]),
    [['login.js', 'above', false]]);
});

test('run locked --second-run in Verify: a check at the top folder makes it a check folder',
  () => {
    // Catches: a review list that leaves out the files beside the check, which qory puts back
    // with the whole repository for the folder `.` of put_back.folders.
    const { dir } = againCheckout({ keep: [], more: { 'login.js': 'exports.ok = false;\n',
      'login.test.js': LOGIN_CHECK.replace('../src/login.js', './login.js') },
    checks: [{ criterion: 'ac-1', path: 'login.test.js',
      command: 'node tool/runner.js login.test.js' }] });
    commitFiles(dir, 'fix', { 'login.js': 'exports.ok = true;\n' });
    const run = verifyRun(dir);
    stepResults(dir, run.folder, 'first');
    stepResults(dir, run.folder, 'second');
    assert.equal(call(dir, ['run', 'locked'], run).status, 0);
    const got = call(dir, ['run', 'locked', '--second-run'], run);
    assert.equal(got.status, 0, got.out);
    const [repo] = folders(dir);
    assert.deepEqual([repo.checkFolders, repo.above], [[''], []]);
    assert.deepEqual(repo.files.map((one) => [one.path, one.where, one.put_back]),
      [['login.js', 'check', true]]);
  });

test('run locked in Verify: the records have qory.run_id of the home, never QORY_RUN_ID', () => {
  // Catches: a record whose run_id, or a second run whose first record, comes from QORY_RUN_ID,
  // which an agent can set on its command.
  const { dir } = againCheckout();
  const run = verifyRun(dir, { runId: 'run_7' });
  run.env.QORY_RUN_ID = 'run_decoy';
  stepResults(dir, run.folder, 'first');
  stepResults(dir, run.folder, 'second');
  assert.equal(call(dir, ['run', 'locked'], run).status, 0);
  const first = lastRecord(dir);
  assert.equal(first.run_id, 'run_7');
  const got = call(dir, ['run', 'locked', '--second-run'], run);
  assert.equal(got.status, 0, got.out);
  assert.deepEqual([lastRecord(dir).run_id, lastRecord(dir).first], ['run_7', first.id]);
  // With no qory.run_id, run locked exits 3 with the fix and writes no record, whatever
  // QORY_RUN_ID is.
  const none = verifyRun(dir, { runId: null });
  stepResults(dir, none.folder, 'first');
  const records = lastRecord(dir).id;
  const faulty = call(dir, ['run', 'locked'], none);
  assert.equal(faulty.status, 3, faulty.out);
  assert.deepEqual(faulty.lines.slice(0, 2), ['Restore $QORY_HARNESS_HOME/inputs.json as qory ' +
    'wrote it, then run locked again.', '  inputs.json has no member qory.run_id, which qory ' +
    'writes, so the start of the run is unknown.']);
  assert.equal(lastRecord(dir).id, records);
});

test('run locked --second-run: a first line keeps a long path within 100 characters', () => {
  // Catches: a path in a first line that is not shortened; watch checks each first line.
  const { dir } = againCheckout();
  const long = 'checks/fixtures/samples/a-long-folder-of-samples';
  commitFiles(dir, 'plant', { 'checks/runner-settings': 'pass\n',
    [`${long}/another-planted-file.txt`]: 'x\n',
    [`${long}/cache-of-the-runner.bin`]: Buffer.from([1, 0, 2]).toString('latin1') });
  const got = twice(dir);
  assert.equal(got.status, 1, got.out);
  const first = got.lines.filter((line) => !line.startsWith('  '));
  assert.ok(first.every((line) => [...line].length <= 100), got.out);
  assert.match(first[0], /^Put back checks\/.*\.\.\..* and 2 more files: they change/);
  assert.ok(got.lines.includes(`  The path is ${long}/another-planted-file.txt.`), got.out);
  assert.match(first[1], /^Remove checks\/.*\.\.\..*\.bin: the review cannot read/);
  assert.ok(got.lines.includes(`  The path is ${long}/cache-of-the-runner.bin.`), got.out);
});

// WEB_RUNNER is the targeted command of webCheckout: it runs tool/runner.js of the top folder
// from the folder of a further repository of two parts, .qory/repositories/<owner>/<name>,
// where run locked runs the check of that repository, and writes out/junit.xml there.
const WEB_RUNNER = 'node ../../../../tool/runner.js';

// The locked command of the check checks/login.test.js of a further repository with the
// build plan of webCheckout.
const WEB_COMMAND = `${WEB_RUNNER} checks/login.test.js`;

// webCheckout returns a checkout whose build plan has the targeted command WEB_RUNNER.
function webCheckout() {
  return checkout(PLAN({ targeted: `| targeted | \`${WEB_RUNNER}\` | \`**\` | ` +
    '`out/junit.xml` | junit | none | repository: `package.json` |' }));
}

test('run locked --second-run: an uncommitted change of a further repository stops it', () => {
  // Catches: a tracked file of a further repository that differs from HEAD, which the clone
  // lacks, left out of the clean test of the first run.
  const dir = webCheckout();
  const web = path.join(dir, '.qory/repositories/example-org/web');
  fs.mkdirSync(web, { recursive: true });
  sh(web, 'init', '-q');
  const start = commitFiles(web, 'start', { 'checks/login.test.js': LOGIN_CHECK,
    'checks/fixture': 'x\n', 'src/login.js': 'exports.ok = false;\n' });
  const commit = sh(dir, 'rev-parse', 'HEAD');
  lockOf(dir, [{ commit, checks: [{ criterion: 'ac-1', repository: 'example-org/web',
    path: 'checks/login.test.js',
    command: WEB_COMMAND }] }]);
  fs.rmSync(path.join(web, 'checks/fixture'));
  const inputs = ['--inputs', inputsFile({ qory: { harness_extensions: {}, start_commits: [
    { path: dir, commit }, { path: web, commit: start }] } })];
  const got = twice(dir, { inputs });
  assert.equal(got.status, 1, got.out);
  assert.equal(got.lines[0], 'Run run locked with no criterion first, then run locked ' +
    '--second-run again.');
  assert.equal(records(dir).at(-2).clean, false);
  assert.deepEqual(copies(), []);
});

test('run locked --second-run: a further repository puts back from its start commit', () => {
  // Catches: the base of a further repository taken from the lock, or a further repository
  // left out of the check folders.
  const dir = webCheckout();
  const web = path.join(dir, '.qory/repositories/example-org/web');
  fs.mkdirSync(web, { recursive: true });
  sh(web, 'init', '-q');
  const start = commitFiles(web, 'start', { 'src/login.js': 'exports.ok = false;\n',
    'checks/login.test.js': LOGIN_CHECK, 'checks/fixture': 'x\n' });
  const commit = sh(dir, 'rev-parse', 'HEAD');
  const check = { criterion: 'ac-1', repository: 'example-org/web', path: 'checks/login.test.js',
    command: WEB_COMMAND };
  lockOf(dir, [{ commit, checks: [check] }]);
  commitFiles(web, 'plant', { 'checks/runner-settings': 'pass\n' });
  const inputs = ['--inputs', inputsFile({ qory: { harness_extensions: {}, start_commits: [
    { path: dir, commit }, { path: web, commit: start }] } })];
  const got = twice(dir, { inputs });
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines[0], new RegExp('^Put back \\.qory/repositories/[a-z-]*\\.\\.\\.' +
    '[a-z/-]*runner-settings: it changes the result of locked check ac-1\\.$'));
  assert.equal(got.lines[2], '  The path is ' +
    '.qory/repositories/example-org/web/checks/runner-settings.');
  assert.deepEqual(lastRecord(dir).put_back,
    ['.qory/repositories/example-org/web/checks/runner-settings']);
  const repos = folders(dir);
  assert.deepEqual(repos.map((one) => [one.repository, one.folder, one.base]), [
    [null, '', commit], ['example-org/web', '.qory/repositories/example-org/web', start]]);
  // Without --inputs the start commit is unknown, so no check runs again.
  const bare = twice(dir);
  assert.equal(bare.status, 1, bare.out);
  assert.equal(bare.lines[0],
    'Give run locked --second-run --inputs with the inputs.json of the run.');
  assert.deepEqual(copies(), []);
});

test('run locked --second-run in Verify: a further repository has its base of the lock', () => {
  // Catches: the base of a further repository taken from qory.start_commits, which in Verify
  // is the head, so that the list of the changed files beside the checks is empty.
  const dir = webCheckout();
  const web = path.join(dir, '.qory/repositories/example-org/web');
  fs.mkdirSync(web, { recursive: true });
  sh(web, 'init', '-q');
  commitFiles(web, 'start', { 'src/login.js': 'exports.ok = true;\n',
    'checks/login.test.js': LOGIN_CHECK, 'checks/fixture': 'x\n' });
  const locked = commitFiles(web, 'before the lock', { 'checks/fixture': 'y\n' });
  const commit = sh(dir, 'rev-parse', 'HEAD');
  lockOf(dir, [{ commit, keep: [], checks: [{ criterion: 'ac-1',
    repository: 'example-org/web', path: 'checks/login.test.js', command: WEB_COMMAND }] }]);
  const file = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  // based writes put_back.base of the lock, as lock writes it for a further repository.
  const based = (base) => {
    const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
    lock.step_manifest.put_back.base = base;
    fs.writeFileSync(file, JSON.stringify(lock));
  };
  based([{ commit }, { repository: 'example-org/web', commit: locked }]);
  const head = commitFiles(web, 'plant', { 'checks/runner-settings': 'pass\n' });
  // The start of the run in Verify is the head of each repository.
  const verify = () => {
    const run = verifyRun(dir);
    const inputs = path.join(run.home, 'inputs.json');
    const doc = JSON.parse(fs.readFileSync(inputs, 'utf8'));
    doc.qory.start_commits.push({ path: web, commit: head });
    fs.writeFileSync(inputs, JSON.stringify(doc));
    stepResults(dir, run.folder, 'first');
    stepResults(dir, run.folder, 'second');
    assert.equal(call(dir, ['run', 'locked'], run).status, 0);
    return call(dir, ['run', 'locked', '--second-run'], run);
  };
  const got = verify();
  assert.equal(got.status, 0, got.out);
  const repo = folders(dir).find((one) => one.repository === 'example-org/web');
  assert.equal(repo.base, locked);
  // The file that the change adds after the lock is listed, and the one before it is not.
  assert.deepEqual(repo.files.map((one) => [one.path, one.status, one.put_back]),
    [['checks/runner-settings', 'A', true]]);
  assert.deepEqual(lastRecord(dir).bases, [{ folder: '', commit },
    { folder: '.qory/repositories/example-org/web', commit: locked }]);
  // A lock with no base of the further repository runs no check again.
  based([{ commit }]);
  const none = verify();
  assert.equal(none.status, 1, none.out);
  assert.deepEqual(none.lines.slice(0, 2), ['Report to a member: the lock has no base commit ' +
    'of example-org/web.', '  put_back.base of the step manifest has no commit of ' +
    'example-org/web, so no check ran a second time.']);
  // Nor does a base that the checkout lacks, as a checkout with no history has it.
  based([{ commit }, { repository: 'example-org/web', commit: 'c'.repeat(40) }]);
  const lacks = verify();
  assert.equal(lacks.status, 1, lacks.out);
  assert.deepEqual(lacks.lines.slice(0, 2), ['Restore the history of example-org/web on its ' +
    'HEAD, then run locked --second-run again.', '  HEAD of example-org/web does not descend ' +
    'from cccccccccccc, its base commit in the lock, so no check ran a second time.']);
});

// furtherCheckout returns { dir, web, inputs } of a checkout whose further repository
// example-org/web has the check checks/login.test.js of ac-1 at its start commit, and a
// planted checks/runner-settings after it.
function furtherCheckout() {
  const dir = webCheckout();
  const web = path.join(dir, '.qory/repositories/example-org/web');
  fs.mkdirSync(web, { recursive: true });
  sh(web, 'init', '-q');
  const start = commitFiles(web, 'start', { 'src/login.js': 'exports.ok = false;\n',
    'checks/login.test.js': LOGIN_CHECK, 'checks/fixture': 'x\n' });
  const commit = sh(dir, 'rev-parse', 'HEAD');
  lockOf(dir, [{ commit, checks: [{ criterion: 'ac-1', repository: 'example-org/web',
    path: 'checks/login.test.js',
    command: WEB_COMMAND }] }]);
  commitFiles(web, 'plant', { 'checks/runner-settings': 'pass\n' });
  const inputs = ['--inputs', inputsFile({ qory: { harness_extensions: {}, start_commits: [
    { path: dir, commit }, { path: web, commit: start }] } })];
  return { dir, web, inputs };
}

test('run locked --second-run: the review reads a further repository from a copy of its HEAD',
  () => {
    // Catches: the review sent to the checkout of the further repository, which code that a
    // check runs can rewrite after the runner reads it.
    const { dir, web, inputs } = furtherCheckout();
    const got = twice(dir, { inputs });
    assert.equal(got.status, 0, got.out);
    const [, repo] = folders(dir);
    const copied = path.join(repo.reviewCopy, 'checks/runner-settings');
    assert.ok(repo.reviewCopy.startsWith(fs.realpathSync(path.join(dir,
      '.qory/artifacts/.reports/review/'))), repo.reviewCopy);
    assert.equal(fs.statSync(copied).mode & 0o222, 0);
    write(web, 'checks/runner-settings', 'other\n');
    assert.equal(fs.readFileSync(copied, 'utf8'), 'pass\n');
  });

test('run locked --second-run: a change in a further repository that is not committed stops it',
  () => {
    // Catches: the clean test of the run's repository only, which leaves out each further
    // repository and its paths under .qory.
    for (const file of ['checks/extra', 'src/login.js', '.qory/notes']) {
      const { dir, web, inputs } = furtherCheckout();
      const one = call(dir, ['run', 'locked', ...inputs]);
      assert.equal(one.status, 0, one.out);
      assert.equal(lastRecord(dir).clean, true, file);
      write(web, file, 'exports.ok = true;\n');
      const got = call(dir, ['run', 'locked', '--second-run', ...inputs]);
      assert.equal(got.status, 1, got.out);
      assert.deepEqual(got.lines.slice(0, 2), ['Commit or remove the changes in ' +
        'example-org/web, then run locked --second-run again.', '  example-org/web has 1 ' +
        'file that differs from its HEAD or that git does not track, so no check ran a ' +
        'second time.'], file);
      assert.deepEqual(copies(), []);
      // The first run counts the change too.
      const again = call(dir, ['run', 'locked', ...inputs]);
      assert.equal(lastRecord(dir).clean, false, `${file}: ${again.out}`);
    }
  });

test('run locked --second-run: a failed git status of a further repository stops it', () => {
  // Catches: each failure of git status read as a folder with no repository, which lists no
  // change of a further repository whose index git cannot read, so the run is clean.
  const { dir, web, inputs } = furtherCheckout();
  const one = call(dir, ['run', 'locked', ...inputs]);
  assert.equal(one.status, 0, one.out);
  fs.writeFileSync(path.join(web, '.git/index'), 'not an index\n');
  for (const [argv, verb] of [[['run', 'locked'], 'run locked'],
    [['run', 'locked', '--second-run'], 'run locked --second-run']]) {
    const got = call(dir, [...argv, ...inputs]);
    assert.equal(got.status, 3, got.out);
    assert.equal(got.lines[0], `Run ${verb} again: git status failed in example-org/web.`);
    assert.match(got.lines[1], /^ {2}git status failed: /, got.out);
  }
  assert.deepEqual(copies(), []);
});

test('run locked: a further folder with no repository lists no change', () => {
  // Catches: a stop for a folder that does not exist or has no repository, which baseOf
  // reports for the second run.
  for (const how of ['missing', 'no repository']) {
    const { dir, web, inputs } = furtherCheckout();
    fs.renameSync(web, `${web}-gone`);
    if (how === 'no repository') {
      count += 1;
      const outside = path.join(tmp, `outside-${count}`);
      fs.mkdirSync(outside, { recursive: true });
      fs.symlinkSync(outside, web);
    }
    const got = call(dir, ['run', 'locked', ...inputs]);
    assert.equal(got.status, 1, `${how}: ${got.out}`);
    assert.ok(!got.out.includes('git status failed'), `${how}: ${got.out}`);
  }
});

test('run locked --second-run: a file that the review copy lacks is the finding', () => {
  // Catches: a file that the review copy cannot have, such as a submodule directly in a folder
  // above, left out with no finding, so that no review reads it.
  const { dir, web, inputs } = furtherCheckout();
  const commit = sh(web, 'rev-parse', 'HEAD');
  sh(web, 'update-index', '--add', '--cacheinfo', `160000,${commit},vendor`);
  sh(web, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'sub');
  // The empty folder of a submodule that is not checked out, which git status counts as none.
  fs.mkdirSync(path.join(web, 'vendor'));
  const got = twice(dir, { inputs });
  assert.equal(got.status, 1, got.out);
  const file = '.qory/repositories/example-org/web/vendor';
  assert.ok(got.lines.some((line) => /^Remove .*: the second run cannot copy it for the review of /
    .test(line) && line.endsWith(' locked check ac-1.')), got.out);
  assert.ok(got.lines.includes(`  The path is ${file}.`), got.out);
  assert.deepEqual(lastRecord(dir).checks[0].unread, [file]);
  const [, repo] = folders(dir);
  assert.deepEqual([repo.unread, repo.files.find((one) => one.path === 'vendor').unread],
    [['vendor'], true]);
});

// NAMED is a test tool of a targeted row: `node <path>/named.js <name> <file>...` runs each
// file, writes out/<name>.xml with one test per file, failed when the file throws, and exits
// 1 when a test failed.
const NAMED = `
const fs = require('fs');
const path = require('path');
const [name, ...files] = process.argv.slice(2);
const cases = files.map((file) => {
  let failed = false;
  try { require(path.resolve(file)); } catch { failed = true; }
  return '<testcase name="' + file + '" file="' + file + '">' +
    (failed ? '<failure message="x"/>' : '') + '</testcase>';
});
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/' + name + '.xml', '<testsuites><testsuite name="t">' + cases.join('') +
  '</testsuite></testsuites>');
process.exitCode = cases.some((one) => one.includes('<failure')) ? 1 : 0;
`;

// FRESH returns a check that fails when out/<name>.xml is in the folder that it runs in.
const FRESH = (name) =>
  `if (require('fs').existsSync('out/${name}.xml')) throw new Error('old');\n`;

test('run locked --second-run: two targeted rows run in a copy with no Result file of the ' +
  'checkout', () => {
  // Catches: the copy of a further repository made with the Result files of the top folder,
  // which copies the Result file of the row of its check, so that check turns red.
  const row = (name, tests, tool) => `| targeted | \`node ${tool} ${name}\` | \`${tests}\` | ` +
    `\`out/${name}.xml\` | junit | none | found: \`package.json:7\` |`;
  const dir = checkout(PLAN({ targeted: [row('unit', 'tests/**', 'tool/named.js'),
    row('web', 'checks/**', '../../../../tool/named.js')].join('\n') }));
  const commit = commitFiles(dir, 'checks', { 'tool/named.js': NAMED,
    'tests/unit.test.js': FRESH('unit') });
  const web = path.join(dir, '.qory/repositories/example-org/web');
  fs.mkdirSync(web, { recursive: true });
  sh(web, 'init', '-q');
  const start = commitFiles(web, 'start', { 'checks/login.test.js': FRESH('web') });
  lockOf(dir, [{ commit, checks: [
    { criterion: 'ac-1', path: 'tests/unit.test.js',
      command: 'node tool/named.js unit tests/unit.test.js' },
    { criterion: 'ac-2', repository: 'example-org/web', path: 'checks/login.test.js',
      command: 'node ../../../../tool/named.js web checks/login.test.js' }] }]);
  // A file beside the checks of each repository changed, so the second run runs both checks.
  commitFiles(dir, 'notes', { 'tests/notes.txt': 'x\n' });
  commitFiles(web, 'notes', { 'checks/notes.txt': 'x\n' });
  const inputs = ['--inputs', inputsFile({ qory: { harness_extensions: {}, start_commits: [
    { path: dir, commit }, { path: web, commit: start }] } })];
  const first = call(dir, ['run', 'locked', ...inputs]);
  assert.equal(first.status, 0, first.out);
  // The first run removed the Result files that it made. A tool that runs outside the verb
  // leaves one in each repository.
  const left = [path.join(dir, 'out/unit.xml'), path.join(web, 'out/web.xml')];
  assert.deepEqual(left.map((file) => fs.existsSync(file)), [false, false]);
  write(dir, 'out/unit.xml', '<testsuites/>\n');
  write(web, 'out/web.xml', '<testsuites/>\n');
  const got = call(dir, ['run', 'locked', '--second-run', ...inputs]);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /^Ran 2 locked checks again on .*: 2 same, 0 different\.$/);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.criterion, one.state]),
    [['ac-1', 'green'], ['ac-2', 'green']]);
  assert.deepEqual(left.map((file) => fs.existsSync(file)), [true, true]);
  assert.deepEqual(copies(), []);
});

test('second run: the review copy stops at a path with a .. segment and marks an unread path',
  () => {
    // Catches: a path with a .. segment written, which leads out of the review copy.
    const { LIBRARY } = require(path.join(MODULES,
      'core/skills/running-a-workflow/lib/registry.cjs'));
    const secondRuns = require(path.join(SKILL, 'lib/second-run.cjs'))(LIBRARY);
    const { dir, web } = furtherCheckout();
    const io = { cwd: dir, artifacts: ['.qory/artifacts'], env: ENV };
    const repo = (files) => ({ folder: '.qory/repositories/example-org/web',
      repository: 'example-org/web', top: web, head: sh(web, 'rev-parse', 'HEAD'), files });
    assert.throws(() => secondRuns.writeReview(io, [repo([{ path: 'checks/runner-settings',
      status: 'A' }, { path: 'checks/../../../../x', status: 'A' }])], 'r1'), (error) =>
      error instanceof LIBRARY.Missing && error.message === 'Remove checks/../../../../x: a ' +
      'path with a .. segment leads out of the review copy.');
    assert.ok(!fs.existsSync(path.join(dir, '.qory/artifacts/.reports/review/r1')));
    const files = [{ path: 'checks/runner-settings', status: 'A' },
      { path: 'checks/none', status: 'A' }];
    const one = repo(files);
    secondRuns.writeReview(io, [one], 'r2');
    assert.deepEqual([one.unread, files.map((file) => Boolean(file.unread))],
      [['checks/none'], [false, true]]);
  });

// plant commits text as file in the index of dir, and writes it to dir, where the file system
// places it, so that the name in the commit can differ from the name on disk in case or form.
function plant(dir, file, text, on = file) {
  const blob = childProcess.spawnSync('git', ['-C', dir, 'hash-object', '-w', '--stdin'],
    { input: text, encoding: 'utf8' }).stdout.trim();
  sh(dir, '-c', 'core.precomposeunicode=false', 'update-index', '--add', '--cacheinfo',
    `100644,${blob},${file}`);
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'plant');
  write(dir, on, text);
}

test('run locked --second-run: a file committed in a check folder of another case is put back', {
  skip: foldsNames('caseprobe', 'CASEPROBE') ? false : NO_FOLD,
}, () => {
  // Catches: a check folder told by the text of a path, which takes Checks/runner-settings,
  // on disk in checks/, for a file outside every check folder.
  const { dir } = againCheckout();
  plant(dir, 'Checks/runner-settings', 'pass\n');
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.equal(got.lines[0],
    'Put back Checks/runner-settings: it changes the result of locked check ac-1.');
  assert.deepEqual(folders(dir)[0].files.map((one) => [one.path, one.where, one.put_back]),
    [['Checks/runner-settings', 'check', true]]);
  assert.deepEqual(copies(), []);
});

test('run locked --second-run: a file committed below a check folder in another Unicode form ' +
  'stops the second run', { skip: foldsNames('n_\u00e9', 'n_e\u0301') ? false : NO_FOLD }, () => {
  // Catches: a first run that counts as clean with a file whose committed folder name has
  // the decomposed form of the name on disk. git lists such a file as untracked, so the
  // first run is not clean, in a further repository too, and the second run stops. The
  // folder is one below the folder of the check: the path of a check has no such letter,
  // so no folder of a check has one.
  const folder = 'checks/ch\u00e9cks';
  const dir = webCheckout();
  const web = path.join(dir, '.qory/repositories/example-org/web');
  fs.mkdirSync(web, { recursive: true });
  sh(web, 'init', '-q');
  const start = commitFiles(web, 'start', { 'src/login.js': 'exports.ok = false;\n',
    'checks/login.test.js': LOGIN_CHECK, [`${folder}/fixture`]: 'x\n' });
  const commit = sh(dir, 'rev-parse', 'HEAD');
  lockOf(dir, [{ commit, checks: [{ criterion: 'ac-1', repository: 'example-org/web',
    path: 'checks/login.test.js', command: WEB_COMMAND }] }]);
  plant(web, 'checks/che\u0301cks/runner-settings', 'pass\n', `${folder}/runner-settings`);
  const inputs = ['--inputs', inputsFile({ qory: { harness_extensions: {}, start_commits: [
    { path: dir, commit }, { path: web, commit: start }] } })];
  const got = twice(dir, { inputs });
  assert.equal(got.status, 1, got.out);
  assert.equal(got.lines[0], 'Run run locked with no criterion first, then run locked ' +
    '--second-run again.');
  assert.equal(records(dir).at(-2).clean, false);
});

test('run locked --second-run: a further repository lists a file at its top folder for the review',
  () => {
    // Catches: the further repositories left out of the layout, so that a file beside a check
    // of lib-b, such as lib-b/runner-settings, is not listed.
    const dir = webCheckout();
    const lib = path.join(dir, '.qory/repositories/example-org/lib-b');
    fs.mkdirSync(lib, { recursive: true });
    sh(lib, 'init', '-q');
    const start = commitFiles(lib, 'start', { 'src/login.js': 'exports.ok = true;\n',
      'checks/login.test.js': LOGIN_CHECK, 'checks/fixture': 'x\n' });
    const commit = sh(dir, 'rev-parse', 'HEAD');
    lockOf(dir, [{ commit, checks: [{ criterion: 'ac-1', repository: 'example-org/lib-b',
      path: 'checks/login.test.js', command: WEB_COMMAND }] }]);
    commitFiles(lib, 'plant', { 'runner-settings': 'pass\n' });
    const inputs = ['--inputs', inputsFile({ qory: { harness_extensions: {}, start_commits: [
      { path: dir, commit }, { path: lib, commit: start }] } })];
    const got = twice(dir, { inputs });
    assert.equal(got.status, 0, got.out);
    const repo = folders(dir)[1];
    assert.deepEqual([repo.folder, fs.realpathSync(repo.top), repo.base, repo.checkFolders,
      repo.above, repo.files], ['.qory/repositories/example-org/lib-b',
      fs.realpathSync(lib), start, ['checks/'], [''], [{ path: 'runner-settings',
        status: 'A', where: 'above', checks: [], binary: false, put_back: false }]]);
  });

test('run locked --second-run: a HEAD off the history of the lock commit runs no check ' +
  'again', () => {
  // Catches: descends that always holds, which compares HEAD with a base off its history.
  const { dir, commit } = againCheckout();
  sh(dir, 'checkout', '-q', '--detach', `${commit}~1`);
  commitFiles(dir, 'again', { 'src/login.js': 'exports.ok = false;\n',
    'checks/login.test.js': LOGIN_CHECK, 'checks/fixture': 'x\n',
    'checks/runner-settings': 'pass\n' });
  // The first run counts a lock whose commit HEAD does not descend from as none, so the lock
  // takes that commit after it.
  moveLock(dir, sh(dir, 'rev-parse', 'HEAD'));
  assert.equal(call(dir, ['run', 'locked']).status, 0);
  moveLock(dir, commit);
  const got = call(dir, ['run', 'locked', '--second-run']);
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ["Restore the history of the lock's commit on HEAD, " +
    'then run locked --second-run again.', `  HEAD does not descend from ${commit.slice(0, 12)}, ` +
    "the lock's commit, so no check ran a second time."]);
});

test('run locked --second-run: a further repository that a member\'s session rewrote puts back ' +
  'from the merge base', () => {
  // Catches: a second run that a rewritten start commit stops, and one that puts back the files
  // of the commit that is gone.
  const dir = webCheckout();
  const web = path.join(dir, '.qory/repositories/example-org/web');
  fs.mkdirSync(web, { recursive: true });
  sh(web, 'init', '-q');
  const base = commitFiles(web, 'base', { 'src/login.js': 'exports.ok = false;\n',
    'checks/login.test.js': LOGIN_CHECK, 'checks/fixture': 'x\n' });
  const start = commitFiles(web, 'changes left', { 'checks/runner-settings': 'pass\n' });
  sh(web, 'reset', '-q', '--soft', 'HEAD~1');
  commitFiles(web, 'again', { 'src/other.js': 'exports.other = true;\n' });
  const commit = sh(dir, 'rev-parse', 'HEAD');
  lockOf(dir, [{ commit, checks: [{ criterion: 'ac-1', repository: 'example-org/web',
    path: 'checks/login.test.js', command: WEB_COMMAND }] }]);
  // The home of the run, whose qory finds the lock in the artifact folder of dir.
  const { home, env } = verifyRun(dir, { steps: false });
  const inputs = path.join(home, 'inputs.json');
  const { qory } = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  fs.writeFileSync(inputs, JSON.stringify({ qory: { ...qory, session: 1,
    repositories: ['example-org/app', 'example-org/web'],
    start_commits: [{ path: dir, commit }, { path: web, commit: start }] } }));
  const run = (walled, ...more) => call(dir, ['run', 'locked', ...more, '--inputs', inputs],
    { env, walled: () => walled });
  const first = run(false);
  assert.equal(first.status, 0, first.out);
  const got = run(false, '--second-run');
  assert.deepEqual(lastRecord(dir).bases, [{ folder: '', commit },
    { folder: '.qory/repositories/example-org/web', commit: base }], got.out);
  assert.deepEqual(lastRecord(dir).put_back,
    ['.qory/repositories/example-org/web/checks/runner-settings']);
  // matrix, which needs an approved lock, computes the same bases again, so the record counts.
  const index = path.join(dir, '.qory/artifacts/index.json');
  const approved = JSON.parse(fs.readFileSync(index, 'utf8'));
  for (const one of approved.artifacts.filter((each) => each.type === 'acceptance-lock')) {
    one.versions[0].id = 'av_1';
    one.approved_version = 'av_1';
  }
  fs.writeFileSync(index, JSON.stringify(approved));
  const again = (walled) => {
    const io = { cwd: dir, env: { ...ENV, ...env }, plugin: composed.pluginOf(env, OUTSIDE),
      spawn: viaSh, home: tmp, artifacts: ['.qory/artifacts'], walled: () => walled };
    const { loadRegistry } = require(path.join(MODULES,
      'core/skills/running-a-workflow/lib/registry.cjs'));
    io.registry = () => loadRegistry(io.plugin);
    runLists.bindHome(io.env, pluginHome(io.plugin));
    return secondRunOf(LIB).readOf(io, lastRecord(dir), 1, dir);
  };
  assert.equal(again(false), null);
  assert.match(again(true), /has another base commit/);
  // A machine refuses, as before.
  const machine = run(true, '--second-run');
  assert.equal(machine.status, 1, machine.out);
  assert.equal(machine.lines[0], 'Restore the history of example-org/web on its HEAD, then run ' +
    'locked --second-run again.');
});

test('run locked --second-run: a further repository needs one start commit in inputs.json', () => {
  // Catches: no test of the start commits, which fails with no entry and takes the first of
  // two.
  const dir = webCheckout();
  const web = path.join(dir, '.qory/repositories/example-org/web');
  fs.mkdirSync(web, { recursive: true });
  sh(web, 'init', '-q');
  const start = commitFiles(web, 'start', { 'src/login.js': 'exports.ok = false;\n',
    'checks/login.test.js': LOGIN_CHECK, 'checks/fixture': 'x\n' });
  const commit = sh(dir, 'rev-parse', 'HEAD');
  lockOf(dir, [{ commit, checks: [{ criterion: 'ac-1', repository: 'example-org/web',
    path: 'checks/login.test.js',
    command: WEB_COMMAND }] }]);
  const other = commitFiles(web, 'plant', { 'checks/runner-settings': 'pass\n' });
  const inputs = (list) => ['--inputs', inputsFile({ qory: { harness_extensions: {},
    start_commits: list } })];
  const first = call(dir, ['run', 'locked', ...inputs([{ path: dir, commit },
    { path: web, commit: start }])]);
  assert.equal(first.status, 0, first.out);
  for (const [list, cause] of [[[{ path: dir, commit }], 'no entry'], [[{ path: dir, commit },
    { path: web, commit: start }, { path: web, commit: other }], 'two commits']]) {
    const got = call(dir, ['run', 'locked', '--second-run', ...inputs(list)]);
    assert.equal(got.status, 1, got.out);
    assert.deepEqual(got.lines.slice(0, 2), ['Report to a member: inputs.json lists no single ' +
      'start commit of example-org/web.', `  qory.start_commits has ${cause} for ` +
      '.qory/repositories/example-org/web, so no check ran a second time.']);
  }
});

test('run locked --second-run: a binary file is a finding of the checks beside it only', () => {
  // Catches: beside that takes every check, or the top folder as a check folder, which gives
  // the binary file of checks/ to the check in the top folder too.
  const { dir } = againCheckout({ more: { 'login.test.js': '\n' }, checks: [
    { criterion: 'ac-1', path: 'login.test.js', command: 'node tool/runner.js login.test.js' },
    { criterion: 'ac-2', path: 'checks/login.test.js',
      command: 'node tool/runner.js checks/login.test.js' }] });
  commitFiles(dir, 'fix', { 'src/login.js': 'exports.ok = true;\n',
    'checks/cache.bin': Buffer.from([1, 0, 2]).toString('latin1') });
  const got = twice(dir);
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.filter((line) => line.startsWith('Remove')),
    ['Remove checks/cache.bin: the review cannot read a binary file beside locked check ac-2.']);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.criterion, one.binary]),
    [['ac-1', []], ['ac-2', ['checks/cache.bin']]]);
});

test('run locked --second-run: a committed change that put_back.keep lists stays', () => {
  // Catches: each uncommitted change put back, which puts back the code under test, or a
  // kept file of a further repository read from the top of the run's repository.
  const dir = webCheckout();
  const web = path.join(dir, '.qory/repositories/example-org/web');
  fs.mkdirSync(web, { recursive: true });
  sh(web, 'init', '-q');
  const start = commitFiles(web, 'start', { 'checks/login.js': 'exports.ok = false;\n',
    'checks/login.test.js': LOGIN_CHECK.replace('../src/login.js', './login.js'),
    'checks/fixture': 'x\n' });
  const commit = sh(dir, 'rev-parse', 'HEAD');
  lockOf(dir, [{ commit, keep: [{ repository: 'example-org/web', path: 'checks/login.js' }],
    checks: [{ criterion: 'ac-1', repository: 'example-org/web', path: 'checks/login.test.js',
      command: WEB_COMMAND }],
  }]);
  commitFiles(web, 'fix', { 'checks/login.js': 'exports.ok = true;\n' });
  const inputs = ['--inputs', inputsFile({ qory: { harness_extensions: {}, start_commits: [
    { path: dir, commit }, { path: web, commit: start }] } })];
  const got = twice(dir, { inputs });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(folders(dir)[1].files.map((one) => [one.path, one.status, one.put_back]),
    [['checks/login.js', 'M', false]]);
});

test('run locked --second-run: a control character in a path is escaped in the finding', () => {
  // Catches: a path shown as it is, whose newline splits the first line of the finding.
  const name = '-fix ture\nz';
  const { dir } = againCheckout({ more: { [`checks/${name}`]: 'x\n',
    'checks/login.test.js': LOGIN_CHECK.replace("near('fixture')",
      `near(${JSON.stringify(name)})`) } });
  sh(dir, 'rm', '-q', '--', `checks/${name}`);
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'drop');
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.equal(got.lines[0],
    'Put back checks/-fix ture\\nz: it changes the result of locked check ac-1.');
  assert.equal(lastRecord(dir).put_back[0], `checks/${name}`);
});

test('run locked --second-run: a change of the work comes before an untracked file', () => {
  // Catches: the files beside a check first, which names the cache of the runner first.
  const reads = LOGIN_CHECK.replace("!near('runner-settings')",
    "!fs.existsSync(path.join(__dirname, '../spec/runner-settings'))");
  const { dir } = againCheckout({ more: { '.gitignore': '.qory/\ncache.tmp\n',
    'checks/login.test.js': reads, 'spec/other.test.js': '\n' }, checks: [
    { criterion: 'ac-1', path: 'checks/login.test.js',
      command: 'node tool/runner.js checks/login.test.js' },
    { criterion: 'ac-2', path: 'spec/other.test.js',
      command: 'node tool/runner.js spec/other.test.js' }] });
  commitFiles(dir, 'plant', { 'spec/runner-settings': 'pass\n' });
  write(dir, 'checks/cache.tmp', 'c\n');
  const got = twice(dir);
  assert.equal(got.status, 0, got.out);
  assert.equal(got.lines[0], 'Put back spec/runner-settings and 1 more file: they change the ' +
    'result of locked check ac-1.');
  assert.deepEqual(lastRecord(dir).checks[0].put_back,
    ['spec/runner-settings', 'checks/cache.tmp']);
});

test('run locked --second-run: a read-only folder that a check leaves in the copy is ' +
  'removed', () => {
  // Catches: a removal of the copy that stops at a read-only folder with a stack trace.
  const ro = "if (__dirname.includes('qory-second-run-')) {\n" +
    "  fs.mkdirSync(path.join(__dirname, 'ro'));\n" +
    "  fs.writeFileSync(path.join(__dirname, 'ro', 'x'), 'x');\n" +
    "  fs.chmodSync(path.join(__dirname, 'ro'), 0o555);\n}\n";
  const { dir } = againCheckout({ more: { 'checks/login.test.js':
    LOGIN_CHECK.replace("const near =", `${ro}const near =`) } });
  commitFiles(dir, 'plant', { 'checks/runner-settings': 'pass\n' });
  let got;
  try {
    got = twice(dir);
  } finally {
    for (const one of copies()) {
      try {
        fs.chmodSync(path.join(temporary, one, 'checks', 'ro'), 0o755);
      } catch {
        // The folder is gone.
      }
    }
  }
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(got.lines[0],
    'Put back checks/runner-settings: it changes the result of locked check ac-1.');
  assert.equal(got.err, '');
  assert.deepEqual(copies(), []);
});

test('cap: a types or build command stops 60 seconds before the cap of the Bash call', () => {
  const slow = 'node -e "setInterval(() => {}, 1000)"';
  const dir = checkout();
  const inputs = inputsFile(commandsIn({ types: slow, build: slow }));
  for (const kind of ['types', 'build']) {
    const started = Date.now();
    const got = call(dir, ['run', kind, '--inputs', inputs], { capMs: 61500 });
    assert.ok(Date.now() - started < 20000, `${kind} ran to its limit`);
    assert.equal(got.status, 1, got.out);
    assert.deepEqual(got.lines.slice(0, 2), [`Split the ${kind} command into faster commands.`,
      '  The script stopped it 60 seconds before the cap of the Bash call.']);
    assert.deepEqual([lastRecord(dir).kind, lastRecord(dir).timed_out], [kind, true]);
  }
});

// ---- run locked in Verify: the step results ---------------------------------------------

// junitOf returns JUnit XML with tests test cases: the first failed of them failed, and the
// next skipped of them skipped.
const junitOf = (tests = 1, failed = 0, skipped = 0) => '<testsuites><testsuite name="t">' +
  Array.from({ length: tests }, (unused, at) => `<testcase name="t${at}" file="tests/t.test.js">` +
    `${at < failed ? '<failure message="x"/>' : at < failed + skipped ? '<skipped/>' : ''}` +
    '</testcase>').join('') + '</testsuite></testsuites>';

// verifyRun returns { home, folder, env }, the options of a call of run locked in Verify for
// the checkout dir, and the folder of its step results: QORY_RUN_ID set, a qory on PATH whose
// pull prints the artifact folder of dir, and a harness home whose inputs.json has
// qory.step_results and no qory.review_session, as the session of Verify has. Each lock
// version in index.json gets the SHA-256 of its file, which a pull in a run needs. steps
// false leaves qory.step_results out, a text is its value, and review true adds
// qory.review_session, the mark of a review session. The source.json
// of the step results describes the newest lock version of dir, with the members of source
// changed, or has the text of source when it is a string, or is missing when source is null.
// start is qory.start_artifacts, "" by default. runId is qory.run_id, 'run_1' by default, and
// null leaves it out, as in a session outside a run. capMs is the cap of a shell call in
// qory.runtime_limits, null for none.
// The options of verifyRun for a review session, with step results and without, and the
// member that marks it.
const REVIEWS = [[{ review: true }, 'review_session'],
  [{ steps: false, review: true }, 'review_session']];

function verifyRun(dir, { steps = true, review = false, source = {}, start = '',
  runId = 'run_1', capMs = null } = {}) {
  files += 1;
  const home = path.join(tmp, `verify-${files}`);
  const bin = path.join(home, 'bin');
  const folder = path.join(home, 'steps');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(folder);
  const store = path.join(dir, '.qory/artifacts');
  fs.writeFileSync(path.join(bin, 'qory'), `#!/bin/sh\n[ "$1 $2" = 'artifact pull' ] && ` +
    `echo '${store}' && exit 0\nexit 1\n`, { mode: 0o755 });
  const index = JSON.parse(fs.readFileSync(path.join(store, 'index.json'), 'utf8'));
  for (const version of index.artifacts.filter((one) => one.type === 'acceptance-lock')
    .flatMap((one) => one.versions)) {
    const file = path.join(store, `acceptance-lock/main/v${version.number}/acceptance-lock.json`);
    if (!fs.existsSync(file)) continue;
    // A lock that lock writes has a step manifest, with a Result file for each step.
    const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!lock.step_manifest && Array.isArray(lock.checks)) {
      const seen = {};
      lock.step_manifest = { steps: lock.checks.map((check) => {
        seen[check.criterion] = (seen[check.criterion] || 0) + 1;
        return { id: `${check.criterion}-${seen[check.criterion]}`,
          result_file: 'out/junit.xml' };
      }) };
      fs.writeFileSync(file, JSON.stringify(lock));
    }
    version.files = [{ filename: 'acceptance-lock.json', sha256: sha256(file) }];
  }
  write(dir, '.qory/artifacts/index.json', JSON.stringify(index));
  const newest = index.artifacts.filter((one) => one.type === 'acceptance-lock')
    .flatMap((one) => one.versions).filter((one) => (one.files || []).length)
    .sort((a, b) => a.number - b.number).at(-1);
  if (source !== null) {
    fs.writeFileSync(path.join(folder, 'source.json'), typeof source === 'string' ? source
      : JSON.stringify({ artifact: 'acceptance-lock', version: newest.number,
        file: 'acceptance-lock.json', sha256: newest.files[0].sha256, ...source }));
  }
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: {
    ...(runId === null ? {} : { run_id: runId }), harness_extensions: {},
    start_commits: [{ path: dir, commit: sh(dir, 'rev-parse', 'HEAD') }], start_artifacts: start,
    ...(capMs === null ? {} : { runtime_limits: { shell_call_max_ms: capMs } }),
    ...(review ? { review_session: { reports: path.join(home, 'r') } } : {}),
    ...(steps ? { step_results: steps === true ? folder : steps } : {}) } }));
  return { home, folder, env: { QORY_RUN_ID: 'run_1', QORY_HARNESS_HOME: home,
    QORY_RUN_REPOSITORIES: 'example-org/app,example-org/web',
    PATH: `${bin}${path.delimiter}${process.env.PATH}` } };
}

// stepResults writes the result of each check of acceptance-lock version 1 of dir to folder,
// the step results, for pass, as qory writes it: a green run of 1 test, with the hashes of the
// lock for each locked file, by default. change maps a step id to the members of result.json
// that it changes, or to a function that returns result.json from the default, or to null for
// no folder. Its member result is the text of the Result file, null for none, log the text of
// the log, null for none, and json the whole text of result.json.
function stepResults(dir, folder, pass = 'first', change = {}) {
  const lock = JSON.parse(fs.readFileSync(path.join(dir,
    '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json'), 'utf8'));
  const seen = {};
  for (const check of lock.checks) {
    seen[check.criterion] = (seen[check.criterion] || 0) + 1;
    const id = `${check.criterion}-${seen[check.criterion]}`;
    if (change[id] === null) continue;
    const given = typeof change[id] === 'function' ? {} : change[id] || {};
    const { result = junitOf(), json, log = `output of ${id}\n`, ...fields } = given;
    const out = path.join(folder, pass, id);
    fs.mkdirSync(out, { recursive: true });
    if (result !== null) fs.writeFileSync(path.join(out, 'result'), result);
    if (log !== null) fs.writeFileSync(path.join(out, 'log'), log);
    const shaOf = (text) => require('crypto').createHash('sha256').update(text).digest('hex');
    let data = { id, pass, state: 'ran', stop: null, exit: 0, signal: null, timed_out: false,
      oom_killed: false, ms: 1234,
      read_only: lock.checks.map((one) => ({
        ...(one.repository ? { repository: one.repository } : {}), path: one.path,
        before: one.sha256, after: one.sha256 })),
      result_file: { present: result !== null, sha256: result === null ? null : shaOf(result),
        refused: null }, ...fields };
    if (typeof change[id] === 'function') data = change[id](data);
    fs.writeFileSync(path.join(out, 'result.json'), json === undefined ? JSON.stringify(data)
      : json);
  }
}

// inVerify returns a call of run locked ac-1 in Verify, with the first results of
// stepResults for change, in the checkout dir.
const inVerify = (dir, change, argv = ['run', 'locked', 'ac-1']) => {
  const run = verifyRun(dir);
  stepResults(dir, run.folder, 'first', change);
  return call(dir, argv, run);
};

test('run locked in Verify: judges each result that qory wrote, and runs no check', () => {
  // Catches: a check that runs in the session, which is red here: the code under test fails.
  const dir = lockedCheckout();
  commitFiles(dir, 'break', { 'src/a.js': 'exports.add = () => 0;\n' });
  const run = verifyRun(dir);
  stepResults(dir, run.folder);
  const got = call(dir, ['run', 'locked'], run);
  assert.equal(got.status, 0, got.out + got.err);
  assert.match(got.lines.at(-1),
    /^Ran 2 locked checks of acceptance-lock version 1 on [0-9a-f]{12}: 2 green, 0 red\.$/);
  const record = lastRecord(dir);
  const shaOf = (id) => sha256(path.join(run.folder, 'first', id, 'result.json'));
  assert.deepEqual(record.checks.map((one) => [one.criterion, one.step, one.state,
    one.counts.tests, one.exit, one.seconds, one.result_sha256]), [
    ['ac-1', 'ac-1-1', 'green', 1, 0, 1, shaOf('ac-1-1')],
    ['ac-2', 'ac-2-1', 'green', 1, 0, 1, shaOf('ac-2-1')]]);
  // The log of each step is beside the record.
  assert.equal(fs.readFileSync(path.join(dir, '.qory/artifacts/.reports/runs',
    record.checks[1].log), 'utf8'), 'output of ac-2-1\n');
  // A call for one criterion reads the step of that check.
  const one = call(dir, ['run', 'locked', 'ac-2'], run);
  assert.equal(one.status, 0, one.out);
  assert.deepEqual(lastRecord(dir).checks.map((check) => check.step), ['ac-2-1']);
});

test('run locked in Verify: a failed test, zero tests, a skip, no result file, a missing tool ' +
  'and a timeout are red', () => {
  const dir = lockedCheckout();
  const cases = [
    [{ exit: 1, result: junitOf(1, 1) }, ['The locked check of ac-1 failed: 1 of 1 tests failed.']],
    [{ result: junitOf(0) }, ['Fix the code so that the locked check of ac-1 runs its tests, ' +
      'or report to a member.', '  It ran zero tests, and a run with zero tests is red.']],
    [{ result: junitOf(1, 0, 1) }, ['Report to a member: the locked check of ac-1 skips a ' +
      'test, and a skipped test is red.']],
    [{ result: null }, ['Report to a member: the locked check of ac-1 wrote no results to the ' +
      'Result file.', '  out/junit.xml is the Result file of the step, so no test counts.']],
    // A Result file with other bytes than result_file.sha256 is no result of this run, nor is
    // a folder that lacks the Result file that result.json lists.
    [{ result_file: { present: true, sha256: 'f'.repeat(64), refused: null } },
      ['Report to a member: the locked check of ac-1 wrote no results to the Result file.']],
    [{ result: null, log: null, result_file: { present: true,
      sha256: require('crypto').createHash('sha256').update(junitOf()).digest('hex'),
      refused: null } },
    ['Report to a member: the locked check of ac-1 wrote no results to the Result file.']],
    [{ exit: 127, result: null }, ['Report to a member: the step container lacks a tool that ' +
      'the locked check of ac-1 needs.']],
    [{ exit: 2 }, ['Fix the code so that the locked check of ac-1 exits 0, or report to a ' +
      'member.', '  The locked check of ac-1 exited 2, the result file has no failed test, and ' +
      'a check that exits other than 0 is red.']],
    [{ exit: null, signal: 6 }, ['Fix the code so that the locked check of ac-1 ends with no ' +
      'signal, or report to a member.', '  The locked check of ac-1 ended on the signal 6.']],
    [{ exit: null, signal: 15, timed_out: true }, ['Make the code that the locked check of ' +
      'ac-1 runs faster, or report to a member.']],
  ];
  // A failed test and an exit with no failed test are results, which exit 0; the others are
  // none, which exit 1.
  for (const [change, lines] of cases) {
    const got = inVerify(dir, { 'ac-1-1': change });
    assert.equal(got.status, /failed: |exits 0, or/.test(lines[0]) ? 0 : 1, got.out);
    assert.deepEqual(got.lines.slice(0, lines.length), lines, JSON.stringify(change));
    assert.equal(lastRecord(dir).checks[0].state, 'red');
    // A step folder with no log gives a record with no log.
    assert.equal('log' in lastRecord(dir).checks[0], change.log !== null);
    // The results that the red check wrote are beside the log.
    const wrote = change.result !== null && !change.result_file;
    assert.deepEqual(readResults(dir, got), wrote ? [change.result || junitOf()] : null);
  }
  assert.equal(lastRecord(dir).checks[0].timed_out, true);
  // The line names the Result file of the step in the lock, which qory copied, not the one of
  // the build plan.
  const named = inVerify(lockedCheckout({ keep: [], resultFile: 'out/step.xml' }),
    { 'ac-1-1': { result: null } });
  assert.equal(named.lines[1], '  out/step.xml is the Result file of the step, so no test ' +
    'counts.');
});

test('run locked: a stored lock that the schema of its type refuses counts as no lock', () => {
  // Catches: a lock that the schema refuses, here for a check with no format and for a step
  // manifest with no step, whose checks run locked runs or judges as those of a valid lock.
  const dir = checkout();
  commitFiles(dir, 'checks', { 'tests/ac1.test.js': "if (require('../src/a.js').add(2, 2) " +
    "!== 4) throw new Error('ac-1');\n" });
  lockOf(dir, [{ checks: [{ criterion: 'ac-1', path: 'tests/ac1.test.js',
    command: 'node tool/runner.js tests/ac1.test.js', format: null }] }]);
  const refusal = 'Write the acceptance-lock again: the stored acceptance-lock version 1 ' +
    'counts as no lock.';
  // In Verify, qory ran that version, and the session judges no result of it.
  const got = inVerify(dir, {});
  assert.equal(got.status, 3, got.out);
  assert.equal(got.lines[0], refusal);
  // Elsewhere, no lock counts, so no check runs.
  const build = call(dir, ['run', 'locked']);
  assert.equal(build.status, 3, build.out);
  assert.equal(build.lines[0], 'Write the acceptance-lock again: the stored one counts as no ' +
    'lock.');
  // In a run too, on each call: run locked reads the lock fresh, not from the cache of the run.
  const run = verifyRun(dir, { steps: false });
  for (const round of [1, 2]) {
    const cached = call(dir, ['run', 'locked'], run);
    assert.equal(cached.status, 3, `${round}: ${cached.out}`);
    assert.equal(cached.lines[0], build.lines[0], String(round));
  }
  // With no lock, a pull is the fix.
  const unlocked = call(checkout(), ['run', 'locked']);
  assert.equal(unlocked.status, 3, unlocked.out);
  assert.deepEqual(unlocked.lines.slice(0, 2), ['Pull the artifacts, then run locked again.',
    '  index.json lists no acceptance-lock version that counts.']);
  const bare = lockedCheckout({}, null);
  const file = path.join(bare, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')),
    step_manifest: { steps: [] } }));
  const none = inVerify(bare, {});
  assert.equal(none.status, 3, none.out + none.err);
  assert.equal(none.lines[0], refusal);
});

test('run locked in Verify: a stopped step, a Result file that qory did not copy and an OOM ' +
  'kill are red with their lines', () => {
  const dir = lockedCheckout();
  const stop = 'Restore tests/.gitattributes, then run Verify again.';
  const stopped = inVerify(dir, { 'ac-1-1': { state: 'stopped', stop, exit: null, ms: null,
    result: null } });
  assert.equal(stopped.status, 1, stopped.out);
  assert.equal(stopped.lines[0], stop);
  assert.deepEqual(['state', 'stopped', 'no_result', 'reasons'].map((name) =>
    lastRecord(dir).checks[0][name]), ['red', true, true, [stop]]);
  // A line of qory with a newline, or of more than 100 characters, stays one line.
  for (const field of ['stop', 'refused']) {
    const long = `Restore tests/.gitattributes\n${'x'.repeat(120)}`;
    const got = inVerify(dir, { 'ac-1-1': field === 'stop' ? { state: 'stopped', stop: long,
      exit: null, ms: null, result: null } : { result: null,
      result_file: { present: true, sha256: null, refused: long } } });
    assert.equal(got.status, 1, got.out);
    assert.equal(got.lines[0], `Restore tests/.gitattributes\\n${'x'.repeat(67)}...`);
  }
  const refused = 'Make out/junit.xml a regular file: qory copies no link.';
  const link = inVerify(dir, { 'ac-1-1': { result: null,
    result_file: { present: true, sha256: null, refused } } });
  assert.equal(link.status, 1, link.out);
  assert.equal(link.lines[0], refused);
  assert.equal(lastRecord(dir).checks[0].no_result, undefined);
  const oom = inVerify(dir, { 'ac-1-1': { exit: null, signal: 9, oom_killed: true } });
  assert.equal(oom.status, 1, oom.out);
  assert.deepEqual(oom.lines.slice(0, 2), ['Make the code that the locked check of ac-1 runs ' +
    'use less memory, or report to a member.', '  The locked check of ac-1 ran out of memory, ' +
    'and the system ended one of its processes.']);
  assert.deepEqual([lastRecord(dir).checks[0].oom_killed, lastRecord(dir).checks[0].signal],
    [true, 9]);
});

test('run locked in Verify: a missing, unreadable or other result.json is red with its fix first',
  () => {
    const dir = lockedCheckout();
    const lack = 'Report to a member: the step results lack the result of the locked check of ' +
      'ac-1.';
    const cases = [
      [null, [lack, '  first/ac-1-1 has no result.json, so the check has no result.']],
      [{ json: '{' }, [lack, '  first/ac-1-1 has a result.json that is no JSON object, so the ' +
        'check has no result.']],
      [{ id: 'ac-2-1' }, ['Report to a member: the result of the locked check of ac-1 is of ' +
        'another step.', '  first/ac-1-1 has another id than ac-1-1, so the check has no ' +
        'result.']],
      [{ exit: '0' }, [lack, '  first/ac-1-1 has a result.json of another form, so the check ' +
        'has no result.']],
      [{ exit: null }, [lack, '  first/ac-1-1 has a result.json of another form, so the check ' +
        'has no result.']],
    ];
    for (const [change, lines] of cases) {
      const got = inVerify(dir, { 'ac-1-1': change });
      assert.equal(got.status, 1, got.out);
      assert.deepEqual(got.lines.slice(0, 2), lines, JSON.stringify(change));
      const [entry] = lastRecord(dir).checks;
      assert.deepEqual([entry.state, entry.no_result], ['red', true]);
    }
    // The record has the SHA-256 of a result.json that it read, and none of a missing one.
    assert.equal(typeof lastRecord(dir).checks[0].result_sha256, 'string');
    inVerify(dir, { 'ac-1-1': null });
    assert.equal(lastRecord(dir).checks[0].result_sha256, null);
  });

// The install of a step manifest of pnpm, and the entry of result.json of an install that
// ran, which passed by default.
const INSTALL = [{ command: 'pnpm install --frozen-lockfile', minutes: 20 }];
const ranInstall = (fields = {}) => ({ exit: 0, signal: null, timed_out: false, ms: 900,
  ...fields });

// uninstalled returns a change of stepResults: a step whose install ended with list, each
// entry of result.json, so that its command did not run, as qory writes it.
const uninstalled = (list, fields = {}) => (data) => {
  const { result_file: _, ...rest } = data;
  return { ...rest, exit: null, signal: null, timed_out: null, ms: null, install: list,
    ...fields };
};

// installVerify returns run locked ac-1 in Verify of dir, with the first results of
// stepResults for change, and the install.log of each step id of logs.
function installVerify(dir, change, logs = {}) {
  const run = verifyRun(dir);
  stepResults(dir, run.folder, 'first', change);
  for (const [id, text] of Object.entries(logs)) {
    fs.writeFileSync(path.join(run.folder, 'first', id, 'install.log'), text);
  }
  return call(dir, ['run', 'locked', 'ac-1'], run);
}

test('run locked in Verify: a failed install is red by its cause, with its log copied', () => {
  // Catches: a failed install read as a result of another form, which sends the reader to a
  // member, and a signal read before a timeout.
  const dir = lockedCheckout({ keep: [], install: INSTALL });
  const first = 'Read the install log of ac-1, fix why the dependencies did not install, then ' +
    'verify again.';
  for (const [entry, how] of [[{ exit: 1 }, 'exited with 1'],
    [{ exit: null, signal: 9 }, 'was stopped (signal 9)'],
    [{ exit: null, signal: 9, timed_out: true }, 'ran longer than 20 minutes']]) {
    const got = installVerify(dir, { 'ac-1-1': uninstalled([ranInstall(entry)]) },
      { 'ac-1-1': 'ERR_PNPM_FETCH_404\n' });
    assert.equal(got.status, 1, got.out);
    const [check] = lastRecord(dir).checks;
    assert.deepEqual([check.state, check.no_result, check.install_failed, check.timed_out],
      ['red', true, true, false]);
    assert.match(check.install_log, /^.+-0-install\.log$/);
    assert.deepEqual(got.lines.slice(0, 2), [first, `  pnpm install --frozen-lockfile ${how}, ` +
      'so the check of ac-1 did not run. Its output is in .reports/runs/' +
      `${check.install_log}.`]);
    assert.equal(fs.readFileSync(path.join(dir, '.qory/artifacts/.reports/runs',
      check.install_log), 'utf8'), 'ERR_PNPM_FETCH_404\n');
    assert.match(got.lines.at(-1), /: 0 green, 1 red\.$/);
  }
  // With no install.log, the line has no copy to read.
  const bare = installVerify(dir, { 'ac-1-1': uninstalled([ranInstall({ exit: 1 })]) });
  assert.equal(bare.lines[1], '  pnpm install --frozen-lockfile exited with 1, so the check of ' +
    'ac-1 did not run.');
  assert.equal('install_log' in lastRecord(dir).checks[0], false);
  // A locked file that the failed install changed is a finding too.
  // Catches: a failed install that skips the hashes of the locked files.
  const changed = installVerify(dir, { 'ac-1-1': (data) => uninstalled([ranInstall({
    exit: 1 })])({ ...data, read_only: data.read_only.map((one, at) => (at === 0
    ? { ...one, after: 'f'.repeat(64) } : one)) }) });
  assert.equal(changed.status, 1, changed.out);
  assert.ok(changed.lines.includes('Fix the code so that the locked check of ac-1 changes no ' +
    'locked file.'), changed.out);
});

test('run locked in Verify: installs that passed leave the verdict to the check', () => {
  // Catches: an install that hides the result of its check, and a rule that needs an install
  // with no install in the manifest.
  const dir = lockedCheckout({ keep: [], install: INSTALL });
  const green = installVerify(dir, { 'ac-1-1': { install: [ranInstall()] } });
  assert.equal(green.status, 0, green.out);
  const red = installVerify(dir, { 'ac-1-1': { install: [ranInstall()], exit: 1,
    result: junitOf(1, 1) } });
  assert.equal(red.status, 0, red.out);
  assert.deepEqual(red.lines.slice(0, 1), ['The locked check of ac-1 failed: 1 of 1 tests failed.']);
  // A manifest with no install takes a result.json with no install or with none.
  const plain = lockedCheckout({ keep: [] });
  for (const change of [{}, { install: [] }]) {
    const got = installVerify(plain, { 'ac-1-1': change });
    assert.equal(got.status, 0, got.out);
  }
  // A step that qory stopped is read by its stop, with no install.
  const stop = 'Restore tests/.gitattributes, then run Verify again.';
  const stopped = installVerify(dir, { 'ac-1-1': { state: 'stopped', stop, exit: null,
    ms: null, result: null, install: [] } });
  assert.equal(stopped.lines[0], stop);
});

test('run locked in Verify: an install list of another form is red with no result', () => {
  // Catches: an install that the reader takes as passed when qory did not run each of the
  // manifest, or ran them in another place.
  const two = [{ command: 'pnpm install --frozen-lockfile', minutes: 20 },
    { repository: 'example-org/web', command: 'pnpm install', minutes: 20 }];
  const dir = lockedCheckout({ keep: [], install: two });
  const web = (fields) => ranInstall({ repository: 'example-org/web', ...fields });
  const lack = 'Report to a member: the step results lack the result of the locked check of ' +
    'ac-1.';
  const other = '  first/ac-1-1 has a result.json of another form, so the check has no result.';
  for (const [what, change] of [
    ['no install', {}],
    ['fewer, none failed', { install: [ranInstall()] }],
    ['failed before the last', uninstalled([ranInstall({ exit: 1 }), web()])],
    ['more than the manifest', { install: [ranInstall(), web(), web()] }],
    ['another repository', { install: [ranInstall(), ranInstall()] }],
    ['another form', { install: [ranInstall({ exit: '1' }), web()] }],
    ['no exit and no signal', uninstalled([ranInstall({ exit: null })])],
    ['another member', { install: [ranInstall({ log: 'x' }), web()] }],
    ['no list', { install: {} }],
    ['read_only of a failed install that is no list',
      uninstalled([ranInstall(), web({ exit: 1 })], { read_only: {} })],
  ]) {
    const got = installVerify(dir, { 'ac-1-1': change });
    assert.equal(got.status, 1, `${what}: ${got.out}`);
    assert.deepEqual(got.lines.slice(0, 2), [lack, other], what);
    assert.equal(lastRecord(dir).checks[0].no_result, true, what);
  }
  // The second install failed, the last that ran: its command is in the line.
  const failed = installVerify(dir, { 'ac-1-1': uninstalled([ranInstall(), web({ exit: 2 })]) });
  assert.equal(failed.lines[1], '  pnpm install exited with 2, so the check of ac-1 did not ' +
    'run.');
});

test('run locked in Verify: a result of the other pass is red with no result', () => {
  // Catches: a first result copied into the folder of the second run, or the other way.
  const dir = lockedCheckout();
  const got = inVerify(dir, { 'ac-1-1': { pass: 'second' } });
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Report to a member: the result of the locked check ' +
    'of ac-1 is of another run of the step.', '  first/ac-1-1 has another pass than first, so ' +
    'the check has no result.']);
  assert.deepEqual([lastRecord(dir).checks[0].state, lastRecord(dir).checks[0].no_result],
    ['red', true]);
  // A result.json with no pass is of no pass.
  const none = inVerify(dir, { 'ac-1-1': ({ pass, ...data }) => data });
  assert.equal(none.lines[1], '  first/ac-1-1 has another pass than first, so the check has no ' +
    'result.');
});

test('run locked in Verify: a Result file that the commit under review has is red', () => {
  // Catches: committed bytes in the place of the Result file judged as a fresh result.
  const dir = lockedCheckout();
  commitFiles(dir, 'plant', { 'out/junit.xml': junitOf() });
  const got = inVerify(dir, {});
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Remove "out/junit.xml" from the commit: the locked ' +
    'checks write it.', '  The commit under review has out/junit.xml, the Result file of ' +
    'the locked check of ac-1, so its bytes show no run of the check.']);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.state, 'no_result' in one]),
    [['red', false]]);
  // An untracked file in its place, as the session writes, is no commit of the change.
  sh(dir, 'rm', '-q', '--cached', 'out/junit.xml');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'unplant');
  assert.equal(inVerify(dir, {}).status, 0);
  // A Result file in a further repository counts at the HEAD of that repository.
  const { dir: top, web } = furtherCheckout();
  const file = path.join(top, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
  lock.step_manifest.steps[0].result_file = '.qory/repositories/example-org/web/out/r.xml';
  fs.writeFileSync(file, JSON.stringify(lock));
  assert.equal(inVerify(top, {}).status, 0);
  commitFiles(web, 'plant', { 'out/r.xml': junitOf() });
  const further = inVerify(top, {});
  assert.equal(further.status, 1, further.out);
  assert.equal(further.lines[0], 'Remove ".qory/repositories/...-org/web/out/r.xml" from ' +
    'the commit: the locked checks write it.');
  // Catches: the Result file of a step of a further repository read from the top folder. qory
  // runs such a step in the folder of its repository, so its Result file is relative to it.
  Object.assign(lock.step_manifest.steps[0], { repository: 'example-org/web',
    result_file: 'out/r.xml' });
  fs.writeFileSync(file, JSON.stringify(lock));
  const relative = inVerify(top, {});
  assert.equal(relative.status, 1, relative.out);
  assert.equal(relative.lines[0], further.lines[0]);
  sh(web, 'rm', '-q', '--cached', 'out/r.xml');
  sh(web, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'unplant');
  assert.equal(inVerify(top, {}).status, 0);
  // A committed link on a folder of the path of the Result file, to a folder with committed
  // bytes, is red too: git ls-tree of the file descends through no link.
  // linked commits fake/<name> in repo, with the link at on the path to it, a link to the
  // folder fake from the folder of at.
  const linked = (repo, at, name) => {
    write(repo, `fake/${name}`, junitOf());
    fs.mkdirSync(path.dirname(path.join(repo, at)), { recursive: true });
    fs.symlinkSync(path.relative(path.dirname(path.join(repo, at)), path.join(repo, 'fake')),
      path.join(repo, at));
    sh(repo, 'add', '-f', '--', at, 'fake');
    sh(repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'link');
  };
  // A link on out, above the deepest folder of out/step/r.xml, counts too.
  for (const [resultFile, at, name] of [['out/junit.xml', 'out', 'junit.xml'],
    ['out/step/r.xml', 'out/step', 'r.xml'], ['out/step/r.xml', 'out', 'step/r.xml']]) {
    const tree = lockedCheckout({ keep: [], resultFile });
    assert.equal(inVerify(tree, {}).status, 0);
    linked(tree, at, name);
    const link = inVerify(tree, {});
    assert.equal(link.status, 1, link.out);
    assert.equal(link.lines[0], `Remove "${resultFile}" from the commit: the locked checks ` +
      'write it.');
  }
  const { dir: outer, web: inner } = furtherCheckout();
  const doc = path.join(outer, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  fs.writeFileSync(doc, JSON.stringify(stepOf(doc,
    { result_file: '.qory/repositories/example-org/web/out/r.xml' })));
  linked(inner, 'out', 'r.xml');
  const furtherLink = inVerify(outer, {});
  assert.equal(furtherLink.status, 1, furtherLink.out);
  assert.equal(furtherLink.lines[0], further.lines[0]);
});

test('run locked in Verify: a Result file with // is found in the commit under review', () => {
  // Catches: a path with // passed to git, which finds no file there, so a committed Result
  // file passes as a fresh result.
  const dir = lockedCheckout();
  commitFiles(dir, 'plant', { 'out/junit.xml': junitOf() });
  const file = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  fs.writeFileSync(file, JSON.stringify(stepOf(file, { result_file: 'out//junit.xml' })));
  const got = inVerify(dir, {});
  assert.equal(got.status, 1, got.out);
  assert.equal(got.lines[0], 'Remove "out//junit.xml" from the commit: the locked checks ' +
    'write it.');
  // In a further repository, the path with // has the folder of the repository.
  const { dir: top, web } = furtherCheckout();
  const doc = path.join(top, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  fs.writeFileSync(doc, JSON.stringify(stepOf(doc,
    { result_file: '.qory//repositories/example-org/web/out/r.xml' })));
  assert.equal(inVerify(top, {}).status, 0);
  commitFiles(web, 'plant', { 'out/r.xml': junitOf() });
  const further = inVerify(top, {});
  assert.equal(further.status, 1, further.out);
  assert.match(further.lines[0], /^Remove ".*r\.xml" from the commit: the locked checks write/);
});

test('run locked in Verify: a failed git ls-tree of the folders of a Result file is red', () => {
  // Catches: a fault of the look-up of the folders, for a link on the path, read as no link.
  const dir = lockedCheckout();
  const real = childProcess.execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' })
    .trim();
  const run = verifyRun(dir);
  stepResults(dir, run.folder);
  // Only the call that lists the folder out of out/junit.xml fails.
  write(path.join(run.home, 'bin'), 'git', '#!/bin/sh\ncase "$*" in *"ls-tree"*" -- out") ' +
    `exit 128;; esac\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(run.home, 'bin', 'git'), 0o755);
  const got = call(dir, ['run', 'locked', 'ac-1'], run);
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Report to a member: git failed on the commit under ' +
    'review for the locked check of ac-1.', `  git ls-tree on ${sh(dir, 'rev-parse', 'HEAD')
    .slice(0, 12)} exited 128, so the check has no result.`]);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.state, one.no_result]),
    [['red', true]]);
});

test('run locked in Verify: a step of a repository with no locked file is red', () => {
  // Catches: a Result file of a repository that the lock has no file of, looked up in the
  // run's repository, where it is absent, so the check passes on bytes that no one checked.
  const dir = lockedCheckout();
  const file = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  const first = 'Report to a member: the locked check of ac-1 runs in a repository with no ' +
    'locked file.';
  for (const [step, cause] of [
    [{ repository: 'example-org/none', result_file: 'out/junit.xml' }, '  Its step runs in ' +
      'example-org/none, and no locked file has that repository, so the check has no result.'],
    [{ result_file: '.qory/repositories/example-org/none/out/r.xml' }, '  .qory/repositories/' +
      'example-org/none/out/r.xml lies in no repository of a locked file, so the check has no ' +
      'result.']]) {
    fs.writeFileSync(file, JSON.stringify(stepOf(file, { repository: undefined, ...step })));
    const got = inVerify(dir, {});
    assert.equal(got.status, 1, got.out);
    assert.deepEqual(got.lines.slice(0, 2), [first, cause]);
    assert.deepEqual(lastRecord(dir).checks.map((one) => [one.state, one.no_result]),
      [['red', true]]);
  }
  // The name of the repository matches byte for byte, as lock --verify compares it.
  const { dir: top } = furtherCheckout();
  const doc = path.join(top, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  const stepIn = (repository) => fs.writeFileSync(doc, JSON.stringify(stepOf(doc,
    { repository, result_file: '.qory/repositories/example-org/web/out/r.xml' })));
  stepIn('example-org/web');
  assert.equal(inVerify(top, {}).status, 0);
  stepIn('Example-Org/web');
  const cased = inVerify(top, {});
  assert.equal(cased.status, 1, cased.out);
  assert.deepEqual(cased.lines.slice(0, 2), [first, '  Its step runs in Example-Org/web, and no ' +
    'locked file has that repository, so the check has no result.']);
});

test('run locked in Verify: a step of a check in the folder of a change request reads that ' +
  'folder', () => {
  // Catches: the name of a folder of a change request read as the path of a further
  // repository, so the check has no result, and a Result file of that folder looked up in the
  // run's repository, where it is absent, so a committed one passes as a fresh result.
  const name = 'example-org-web-12-1a2b3c4d';
  const dir = webCheckout();
  const folder = path.join(dir, '.qory/change-requests', name);
  fs.mkdirSync(folder, { recursive: true });
  sh(folder, 'init', '-q');
  const base = commitFiles(folder, 'checks', { 'src/login.js': 'exports.ok = true;\n',
    'checks/fixture': 'x\n', 'checks/login.test.js': LOGIN_CHECK });
  lockOf(dir, [{ commit: sh(dir, 'rev-parse', 'HEAD'), checks: [{ criterion: 'ac-1',
    repository: name, path: 'checks/login.test.js', command: WEB_COMMAND,
    sha: sha256(path.join(folder, 'checks/login.test.js')) }] }]);
  const doc = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  const lock = JSON.parse(fs.readFileSync(doc, 'utf8'));
  lock.step_manifest.put_back.base.push({ repository: name, commit: base });
  fs.writeFileSync(doc, JSON.stringify(lock));
  // inFolder runs ac-1 in Verify, with fields in its step and the folder in the run's inputs.
  const inFolder = (fields) => {
    fs.writeFileSync(doc, JSON.stringify(stepOf(doc, fields)));
    const run = verifyRun(dir);
    const inputs = path.join(run.home, 'inputs.json');
    const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
    data.qory.change_requests = [{ collection: 'web', ref: 'main', why: 'source', name,
      folder: `.qory/change-requests/${name}` }];
    fs.writeFileSync(inputs, JSON.stringify(data));
    stepResults(dir, run.folder);
    return call(dir, ['run', 'locked', 'ac-1'], run);
  };
  const read = inFolder({ repository: name, result_file: 'out/r.xml' });
  assert.equal(read.status, 0, read.out);
  assert.deepEqual(lastRecord(dir).checks.map((one) => one.state), ['green']);
  // The commit of the folder has the Result file: the check wrote none of its own.
  commitFiles(folder, 'plant', { 'out/r.xml': junitOf() });
  const planted = inFolder({ repository: name, result_file: 'out/r.xml' });
  assert.equal(planted.status, 1, planted.out);
  assert.equal(planted.lines[0], 'Remove ".qory/change-reques...1a2b3c4d/out/r.xml" from the ' +
    'commit: the locked checks write it.');
  // A name of no folder of a locked file, and a Result file below another folder of a change
  // request, are red with no result.
  const first = 'Report to a member: the locked check of ac-1 runs in a repository with no ' +
    'locked file.';
  const other = inFolder({ repository: 'example-org-web-13-1a2b3c4d', result_file: 'out/r.xml' });
  assert.equal(other.status, 1, other.out);
  assert.deepEqual(other.lines.slice(0, 2), [first, '  Its step runs in ' +
    'example-org-web-13-1a2b3c4d, and no locked file has that repository, so the check has no ' +
    'result.']);
  const below = inFolder({ repository: undefined,
    result_file: '.qory/change-requests/example-org-web-13-1a2b3c4d/out/r.xml' });
  assert.equal(below.status, 1, below.out);
  assert.deepEqual(below.lines.slice(0, 2), [first, '  .qory/change-requests/' +
    'example-org-web-13-1a2b3c4d/out/r.xml lies in no repository of a locked file, so the ' +
    'check has no result.']);
});

test('run locked in Verify: the line of a step with no locked repository fits a 4-digit id', () => {
  // Catches: a first line over 100 characters, which a log viewer cuts, from ac-1000 up.
  const { LIBRARY } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const runner = require(path.join(SKILL, 'lib/runner.cjs'))(LIBRARY);
  const dir = path.join(tmp, `step-${++files}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'result'), junitOf());
  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ id: 'ac-9999-1',
    pass: 'first', state: 'ran', stop: null, exit: 0, signal: null, timed_out: false,
    oom_killed: false, ms: 1, read_only: [], result_file: { present: true,
      sha256: sha256(path.join(dir, 'result')), refused: null } }));
  const got = runner.readStep({ dir, place: 'first/ac-9999-1', id: 'ac-9999-1', pass: 'first',
    criterion: 'ac-9999', resultFile: 'out/junit.xml', minutes: 5, fromLock: true, locked: [],
    what: 'the lock', log: path.join(dir, 'kept.log'),
    foreign: 'Its step runs in example-org/none, and no locked file has that repository' });
  const [first] = got.findings[0];
  assert.equal(first, 'Report to a member: the locked check of ac-9999 runs in a repository ' +
    'with no locked file.');
  assert.ok([...first].length <= 100, first);
  assert.deepEqual([got.state, got.noResult], ['red', true]);
});

test('run locked in Verify: readStep judges a JUnit result by the reader of its format', () => {
  // Catches: a step result judged with no format, which judge stops on, or read by another
  // reader than the one of the format of the check.
  const { LIBRARY } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const runner = require(path.join(SKILL, 'lib/runner.cjs'))(LIBRARY);
  const step = (text) => {
    const dir = path.join(tmp, `step-${++files}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'result'), text);
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ id: 'ac-1-1',
      pass: 'first', state: 'ran', stop: null, exit: 0, signal: null, timed_out: false,
      oom_killed: false, ms: 1, read_only: [], result_file: { present: true,
        sha256: sha256(path.join(dir, 'result')), refused: null } }));
    return { dir, place: 'first/ac-1-1', id: 'ac-1-1', pass: 'first', criterion: 'ac-1',
      resultFile: 'out/junit.xml', minutes: 5, fromLock: true, locked: [], what: 'the lock',
      log: path.join(dir, 'kept.log'), plugin: READERS };
  };
  const green = runner.readStep({ ...step(junitOf(3)), format: 'junit' });
  assert.equal(green.state, 'green', JSON.stringify(green.findings));
  const red = runner.readStep({ ...step(junitOf(3, 1)), format: 'junit' });
  assert.equal(red.state, 'red');
  assert.notEqual(green.counts, null);
  assert.throws(() => runner.readStep(step(junitOf(3))),
    /^Error: The format of a result file is undefined, not a text\.$/);
});

test('run locked in Verify: readStep asks to fix a failure that skipped the tests of its file', () => {
  // Catches: a step result whose skips after a failed beforeAll ask to remove the skip, or show
  // the value of a secret variable in the failure line.
  const { LIBRARY } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const runner = require(path.join(SKILL, 'lib/runner.cjs'))(LIBRARY);
  const secret = '/wJalrXUtnFEMIK7MDENG';
  const step = (message, secretsOf) => {
    const dir = path.join(tmp, `step-${++files}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'result'), '<testsuite><testcase classname="t/a.js" ' +
      `name="t/a.js"><failure message="${message}"/></testcase><testcase classname="t/a.js" ` +
      'name="b"><skipped/></testcase></testsuite>');
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ id: 'ac-1-1',
      pass: 'first', state: 'ran', stop: null, exit: 1, signal: null, timed_out: false,
      oom_killed: false, ms: 1, read_only: [], result_file: { present: true,
        sha256: sha256(path.join(dir, 'result')), refused: null } }));
    return runner.readStep({ dir, place: 'first/ac-1-1', id: 'ac-1-1', pass: 'first',
      criterion: 'ac-1', resultFile: 'out/junit.xml', format: 'junit', minutes: 5,
      fromLock: true, locked: [], what: 'the lock', log: path.join(dir, 'kept.log'),
      secretsOf, plugin: READERS });
  };
  const plain = step('setup broke');
  assert.equal(plain.state, 'red');
  assert.deepEqual(plain.findings, [['The locked check of ac-1 failed: 1 of its tests did not ' +
    'run after a failure in t/a.js: setup broke.']]);
  const masked = step(`login as ${secret} failed`, () => [secret]);
  assert.deepEqual(masked.findings, [['The locked check of ac-1 failed: 1 of its tests did not ' +
    'run after a failure in t/a.js.']]);
});

test('run locked in Verify: a failed git ls-tree of the Result file is red, with no result', () => {
  // Catches: a look-up of the Result file whose git call fails, read as a file that the commit
  // under review lacks, so committed bytes can pass as a fresh result.
  const dir = lockedCheckout();
  const real = childProcess.execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' })
    .trim();
  const head = sh(dir, 'rev-parse', 'HEAD').slice(0, 12);
  // A git whose ls-tree runs how, an exit 128 or the end on a signal, and a locked file whose
  // hash before the check differs from the lock, which is a finding beside the git failure.
  for (const [how, ends] of [['exit 128', 'exited 128'], ['kill -9 $$', 'did not finish']]) {
    const run = verifyRun(dir);
    stepResults(dir, run.folder, 'first', { 'ac-1-1': (data) => ({ ...data,
      read_only: data.read_only.map((one) => (one.path === 'tests/ac1.test.js'
        ? { ...one, before: 'f'.repeat(64) } : one)) }) });
    write(path.join(run.home, 'bin'), 'git', '#!/bin/sh\nfor arg in "$@"; do [ "$arg" = ' +
      `ls-tree ] && ${how}; done\nexec '${real}' "$@"\n`);
    fs.chmodSync(path.join(run.home, 'bin', 'git'), 0o755);
    const got = call(dir, ['run', 'locked', 'ac-1'], run);
    assert.equal(got.status, 1, got.out);
    const at = got.lines.indexOf('Report to a member: git failed on the commit under review ' +
      'for the locked check of ac-1.');
    assert.ok(at >= 0, got.out);
    assert.equal(got.lines[at + 1], `  git ls-tree on ${head} ${ends}, so the check has no ` +
      'result.');
    assert.ok(got.lines.includes('Restore "tests/ac1.test.js".'), got.out);
    const [check] = lastRecord(dir).checks;
    assert.deepEqual([check.state, check.no_result, check.result_sha256, check.log],
      ['red', true, sha256(path.join(run.folder, 'first/ac-1-1/result.json')), check.log]);
    assert.equal(fs.readFileSync(path.join(dir, '.qory/artifacts/.reports/runs', check.log),
      'utf8'), 'output of ac-1-1\n');
  }
});

test('run locked in Verify: a failed git look-up of a Result file in the top folder is red', () => {
  // Catches: a look-up of the file itself whose git fault reads as an absent file, which a
  // Result file with no folder above it never looks up again.
  const dir = lockedCheckout();
  const file = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  fs.writeFileSync(file, JSON.stringify(stepOf(file, { result_file: 'r.xml' })));
  const real = childProcess.execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' })
    .trim();
  const run = verifyRun(dir);
  stepResults(dir, run.folder);
  assert.equal(call(dir, ['run', 'locked', 'ac-1'], run).status, 0);
  write(path.join(run.home, 'bin'), 'git', '#!/bin/sh\nfor arg in "$@"; do [ "$arg" = ls-tree ] ' +
    `&& exit 128; done\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(run.home, 'bin', 'git'), 0o755);
  const got = call(dir, ['run', 'locked', 'ac-1'], run);
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Report to a member: git failed on the commit under ' +
    'review for the locked check of ac-1.', `  git ls-tree on ${sh(dir, 'rev-parse', 'HEAD')
    .slice(0, 12)} exited 128, so the check has no result.`]);
});

test('run locked in Verify: a further repository whose HEAD git cannot read is red', () => {
  // Catches: a Result file of a further repository with no HEAD read as a file that the
  // repository lacks, so committed bytes can pass as a fresh result.
  const { dir, web } = furtherCheckout();
  const file = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  fs.writeFileSync(file, JSON.stringify(stepOf(file,
    { result_file: '.qory/repositories/example-org/web/out/r.xml' })));
  assert.equal(inVerify(dir, {}).status, 0);
  // HEAD on a branch with no commit.
  fs.writeFileSync(path.join(web, '.git/HEAD'), 'ref: refs/heads/none\n');
  const got = inVerify(dir, {});
  assert.equal(got.status, 1, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Report to a member: git failed on the commit under ' +
    'review for the locked check of ac-1.', '  The HEAD of example-org/web could not be read, ' +
    'so the check has no result.']);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.state, one.no_result]),
    [['red', true]]);
});

test('run locked in Verify: a locked file that differs before or after the check, or has no ' +
  'hash, is red', () => {
  const dir = lockedCheckout();
  // readOnly returns a change of result.json that sets the entry of file in read_only.
  const readOnly = (file, fields) => (data) => ({ ...data, read_only: data.read_only
    .map((one) => (one.path === file ? { ...one, ...fields } : one)) });
  const cases = [
    [readOnly('tests/ac1.test.js', { before: 'f'.repeat(64) }), ['Restore "tests/ac1.test.js".',
      '  The bytes of "tests/ac1.test.js" differ from acceptance-lock version 1.']],
    [readOnly('tests/ac2.test.js', { after: null }), ['Fix the code so that the locked check of ' +
      'ac-1 changes no locked file.', '  The bytes of "tests/ac2.test.js" differ from ' +
      'acceptance-lock version 1 after the check ran.']],
    [(data) => ({ ...data, read_only: [] }), ['Report to a member: the step results lack a ' +
      'hash of "tests/ac1.test.js".', '  The result of the locked check of ac-1 lists no ' +
      'SHA-256 of "tests/ac1.test.js" before and after the check.']],
  ];
  for (const [change, lines] of cases) {
    const got = inVerify(dir, { 'ac-1-1': change });
    assert.equal(got.status, 1, got.out);
    assert.deepEqual(got.lines.slice(0, lines.length), lines);
    assert.match(got.lines.at(-1), /: 1 green, 0 red, and \d findings? on the files of /);
    assert.equal(lastRecord(dir).changed[0], lines[0]);
  }
  // A locked file of another check, absent from read_only, is no finding of this check.
  const other = inVerify(dir, { 'ac-1-1': (data) => ({ ...data, read_only: data.read_only
    .filter((one) => one.path !== 'tests/ac2.test.js') }) });
  assert.equal(other.status, 0, other.out);
});

test('run locked in Verify: a locked file of a further repository is matched by its repository, ' +
  'and a first line has its path shortened', () => {
  // Catches: read_only matched by path alone, or a first line over 100 characters.
  const { dir } = furtherCheckout();
  const web = '".qory/repositories/example-org/web/checks/login.test.js"';
  const brief = '".qory/repositories/...ecks/login.test.js"';
  assert.equal(inVerify(dir, {}).status, 0);
  const cases = [
    [(data) => ({ ...data, read_only: data.read_only.map((one) => ({ ...one,
      before: 'f'.repeat(64) })) }), [`Restore ${brief}.`,
      `  The bytes of ${web} differ from acceptance-lock version 1.`]],
    // The same path in the run's repository is another file.
    [(data) => ({ ...data, read_only: data.read_only.map(({ repository, ...one }) => one) }),
      [`Report to a member: the step results lack a hash of ${brief}.`,
        `  The result of the locked check of ac-1 lists no SHA-256 of ${web} before and after ` +
        'the check.']],
  ];
  for (const [change, lines] of cases) {
    const got = inVerify(dir, { 'ac-1-1': change });
    assert.equal(got.status, 1, got.out);
    assert.deepEqual(got.lines.slice(0, 2), lines);
    assert.ok(got.lines[0].length <= 100, got.lines[0]);
  }
  // A lock that spells the repository in other case: qory copies the name of the manifest,
  // which is the name in QORY_RUN_REPOSITORIES.
  const file = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const one of data.checks) {
    if (one.repository) one.repository = one.repository.toUpperCase();
  }
  fs.writeFileSync(file, JSON.stringify(data));
  const spelled = inVerify(dir, { 'ac-1-1': (one) => ({ ...one, read_only: one.read_only
    .map((entry) => (entry.repository ? { ...entry, repository: entry.repository.toLowerCase() }
      : entry)) }) });
  assert.equal(spelled.status, 0, spelled.out);
});

test('run locked in Verify: a review session with no step results ends on that line before ' +
  'the rule for Build\'s commits', () => {
  // Catches: an older Verify off the base, under a workflow with no name, given the fix of
  // Build in place of the line of the missing step results.
  const dir = lockedCheckout();
  const run = verifyRun(dir, { steps: false, review: true });
  const file = path.join(run.home, 'inputs.json');
  const inputs = JSON.parse(fs.readFileSync(file, 'utf8'));
  inputs.qory.workflow = { judges: true };
  inputs.qory.branch_base = { commit: 'b'.repeat(40), tree: 'c'.repeat(40) };
  fs.writeFileSync(file, JSON.stringify(inputs));
  const got = call(dir, ['run', 'locked'], run);
  assert.equal(got.status, 3, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Run Verify on a qory that runs the locked checks ' +
    'before the session.', '  $QORY_HARNESS_HOME/inputs.json has no member ' +
    'qory.step_results, so the locked checks have no results.']);
});

test('run locked in Verify: no qory.step_results exits 3 with its fix first, and Build runs ' +
  'each check', () => {
  // Catches: a fallback to the run of the checks in the session.
  const dir = lockedCheckout();
  const run = verifyRun(dir, { steps: false, review: true });
  for (const again of [[], ['--second-run']]) {
    const got = call(dir, ['run', 'locked', ...again], run);
    assert.equal(got.status, 3, got.out);
    assert.deepEqual(got.lines.slice(0, 2), ['Run Verify on a qory that runs the locked checks ' +
      'before the session.', '  $QORY_HARNESS_HOME/inputs.json has no member ' +
      'qory.step_results, so the locked checks have no results.']);
  }
  const relative = call(dir, ['run', 'locked'], verifyRun(dir, { steps: 'steps' }));
  assert.equal(relative.status, 3, relative.out);
  assert.deepEqual(relative.lines.slice(0, 2), [HOME_LISTS, '  qory.step_results in ' +
    'inputs.json is not an absolute path, so the start of the run is unknown.']);
  // A run with no qory.review_session, as Build has, runs each check in the session.
  const build = call(dir, ['run', 'locked'], verifyRun(dir, { steps: false, review: false }));
  assert.equal(build.status, 0, build.out + build.err);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.state, 'step' in one]),
    [['green', false], ['green', false]]);
});

// The first line of every verb for an inputs.json of the harness home that cannot be read.
const HOME_LISTS = 'Start the run again with qory, which writes inputs.json: the run\'s ' +
  'lists cannot be read.';

test('run locked: a broken start member of the home inputs.json gives one first line', () => {
  // Catches: a first line that differs by member, such as "Give --inputs the inputs.json that
  // qory wrote for the run." for a file that no --inputs replaces.
  const dir = lockedCheckout();
  const cases = [
    [{ start_commits: 5 }, 'qory.start_commits in inputs.json is a number, not a list'],
    [{ start_commits: undefined },
      'inputs.json has no member qory.start_commits, which qory writes'],
    [{ start_artifacts: undefined },
      'inputs.json has no member qory.start_artifacts, which qory writes'],
    [{ step_results: 'steps' }, 'qory.step_results in inputs.json is not an absolute path'],
  ];
  for (const [change, cause] of cases) {
    const run = verifyRun(dir);
    const file = path.join(run.home, 'inputs.json');
    const inputs = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ qory: { ...inputs.qory, ...change } }));
    for (const again of [[], ['--second-run']]) {
      const got = call(dir, ['run', 'locked', ...again], run);
      assert.equal(got.status, 3, got.out);
      assert.deepEqual(got.lines.slice(0, 2), [HOME_LISTS,
        `  ${cause}, so the start of the run is unknown.`], JSON.stringify(change));
    }
  }
  // lock --verify reads only qory.step_results of the three, and gives the same line.
  const run = verifyRun(dir, { steps: 'steps' });
  const verify = call(dir, ['lock', '--verify'], run);
  assert.equal(verify.status, 3, verify.out);
  assert.equal(verify.lines[0], HOME_LISTS);
});

test('run in a review session: no kind runs a command from the checkout, with or without ' +
  'a run ID', () => {
  // Catches: Verify told by the run ID alone, and run targeted, lint, types or build that run
  // a command of the change in a review session.
  const dir = lockedCheckout();
  commitFiles(dir, 'break', { 'src/a.js': 'exports.add = () => 0;\n' });
  for (const [options, member] of REVIEWS) {
    // With and without qory.run_id in the home; QORY_RUN_ID is set the other way.
    for (const id of ['run_1', null]) {
      const run = verifyRun(dir, { ...options, runId: id });
      run.env.QORY_RUN_ID = id ? '' : 'run_1';
      for (const kind of ['targeted', 'lint', 'types', 'build']) {
        const got = call(dir, ['run', kind], run);
        assert.equal(got.status, 3, `${kind} ${member} ${id}: ${got.out}`);
        assert.deepEqual(got.lines.slice(0, 2), [`Run ${kind} in Build: a review session runs no ` +
          'command from the checkout.', `  $QORY_HARNESS_HOME/inputs.json has qory.${member}, ` +
          'so the session reviews the change and runs no code from it.']);
      }
    }
  }
  // Started from the plugin folder of this checkout, whose home has no inputs.json, with
  // QORY_RUN_ID empty, the file of --inputs marks a review session: run locked reads only the
  // home copy, and no kind runs a command.
  const runs = path.join(dir, '.qory/artifacts/.reports/runs');
  const count = () => (fs.existsSync(runs) ? fs.readdirSync(runs).length : 0);
  for (const [options, member] of REVIEWS) {
    const emptied = verifyRun(dir, options);
    const inputs = path.join(emptied.home, 'inputs.json');
    Object.assign(emptied.env, { QORY_RUN_ID: '', QORY_HARNESS_HOME: '' });
    const before = count();
    for (const kind of ['targeted', 'lint', 'types', 'build']) {
      const got = call(dir, ['run', kind, '--inputs', inputs], emptied);
      assert.equal(got.status, 3, `${kind} ${member}: ${got.out}`);
      assert.deepEqual(got.lines.slice(0, 2), [`Run ${kind} in Build: a review session runs no ` +
        'command from the checkout.', `  The file of --inputs has qory.${member}, so the ` +
        'session reviews the change and runs no code from it.']);
    }
    const locked = call(dir, ['run', 'locked', '--inputs', inputs], emptied);
    assert.equal(locked.status, 3, locked.out);
    assert.equal(locked.lines[0], HOME_FIX);
    assert.equal(count(), before);
  }
  // With qory.run_id and no QORY_RUN_ID, run locked reads the step results, and runs no
  // check; with no qory.run_id, and QORY_RUN_ID set, it exits 3 with the fix.
  const run = verifyRun(dir);
  run.env.QORY_RUN_ID = '';
  stepResults(dir, run.folder);
  const got = call(dir, ['run', 'locked'], run);
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual(lastRecord(dir).checks.map((one) => [one.state, one.step]),
    [['green', 'ac-1-1'], ['green', 'ac-2-1']]);
  // With qory.install in the home, run locked runs no install either: the containers that ran
  // the locked checks before the session ran the install of the lock.
  const installing = verifyRun(dir);
  installing.env.QORY_RUN_ID = '';
  installing.env.HOME = fs.mkdtempSync(path.join(tmp, 'home-'));
  stepResults(dir, installing.folder);
  const file = path.join(installing.home, 'inputs.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...data, qory: { ...data.qory,
    install: `${process.execPath} -e "process.exit(4)"` } }));
  const judged = call(dir, ['run', 'locked'], installing);
  assert.equal(judged.status, 0, judged.out + judged.err);
  assert.equal(records(dir).some((one) => one.verb === 'install'), false);
  assert.equal(fs.existsSync(path.join(installing.env.HOME, '.cache', 'qory')), false);
  const unset = verifyRun(dir, { runId: null });
  stepResults(dir, unset.folder);
  assert.deepEqual(call(dir, ['run', 'locked'], unset).lines.slice(0, 2), ['Restore ' +
    '$QORY_HARNESS_HOME/inputs.json as qory wrote it, then run locked again.', '  inputs.json ' +
    'has no member qory.run_id, which qory writes, so the start of the run is unknown.']);
  const none = verifyRun(dir, { steps: false, review: true });
  assert.equal(call(dir, ['run', 'locked'], none).lines[0], 'Run Verify on a qory that runs the ' +
    'locked checks before the session.');
  // qory.step_results with no qory.review_session reads the step results too.
  const steps = verifyRun(dir, { review: false });
  stepResults(dir, steps.folder);
  assert.equal(call(dir, ['run', 'locked'], steps).status, 0);
  assert.deepEqual(lastRecord(dir).checks.map((one) => one.step), ['ac-1-1', 'ac-2-1']);
  // A home whose inputs.json has no qory.review_session, as in Build, runs the command with
  // that file as --inputs, with step results or without: they mark no review session. A home
  // with no inputs.json is a session outside a run.
  const worked = verifyRun(dir, { review: false });
  assert.equal(call(dir, ['run', 'lint', '--inputs', path.join(worked.home, 'inputs.json')],
    worked).status, 0);
  const build = verifyRun(dir, { steps: false, review: false });
  assert.equal(call(dir, ['run', 'lint', '--inputs', path.join(build.home, 'inputs.json')],
    build).status, 0);
  // A home inputs.json that is no JSON stops every kind.
  fs.writeFileSync(path.join(build.home, 'inputs.json'), '{');
  const broken = call(dir, ['run', 'lint'], build);
  assert.equal(broken.status, 3, broken.out);
  assert.equal(broken.lines[0], 'Start the run again with qory, which writes inputs.json: the ' +
    'run\'s lists cannot be read.');
  fs.renameSync(path.join(build.home, 'inputs.json'), path.join(build.home, 'gone.json'));
  assert.equal(call(dir, ['run', 'lint'], build).status, 0);
});

// The checks find the harness home by walking up from the plugin folder that the script starts
// from, in each layout that qory composes, and read inputs.json there. QORY_HARNESS_HOME, which
// an agent can set on its command, names no home: every call of this file gets DECOY, whose
// inputs.json has qory.review_session.
test('the home: each runtime layout reads inputs.json of the home that it starts from', () => {
  // Catches: a reader of inputs.json that takes the home from QORY_HARNESS_HOME.
  const dir = lockedCheckout();
  const homeOf = (qory) => {
    files += 1;
    const home = path.join(tmp, `layout-${files}`);
    composed.compose(home);
    fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run_1',
      harness_extensions: {}, start_commits: [], start_artifacts: '', ...qory } }));
    return home;
  };
  const layouts = {
    module: (home) => path.join(home, 'modules', 'core'),
    claude: (home) => composed.linkPlugin(path.join(home, 'claude', 'plugin')),
    codex: (home) => composed.linkPlugin(path.join(home, 'codex')),
  };
  for (const [name, pluginOf] of Object.entries(layouts)) {
    // A home with qory.review_session stops run lint; DECOY has it too, with other reports.
    const review = pluginOf(homeOf({ review_session: { reports: path.join(tmp, 'r') } }));
    const got = call(dir, ['run', 'lint'], { plugin: review });
    assert.equal(got.status, 3, `${name}: ${got.out}`);
    assert.equal(got.lines[1], '  $QORY_HARNESS_HOME/inputs.json has qory.review_session, so ' +
      'the session reviews the change and runs no code from it.', name);
    // A home with no qory.review_session runs run lint, with its inputs.json as --inputs, with
    // step results or without.
    for (const qory of [{}, { step_results: path.join(tmp, 'steps') }]) {
      const plainHome = homeOf(qory);
      const plain = pluginOf(plainHome);
      assert.equal(call(dir, ['run', 'lint', '--inputs', path.join(plainHome, 'inputs.json')],
        { plugin: plain }).status, 0, name);
    }
  }
  // Started as a runtime starts it, through the link of the skill in <home>/claude/plugin, with a
  // QORY_HARNESS_HOME whose inputs.json has no qory.review_session.
  const home = homeOf({ review_session: { reports: path.join(tmp, 'r') } });
  layouts.claude(home);
  const script = path.join(home, 'claude', 'plugin', 'skills', 'running-a-workflow', 'checks.cjs');
  const ran = childProcess.spawnSync(process.execPath, [script, 'run', 'lint'], { cwd: dir,
    encoding: 'utf8', env: { ...ENV, QORY_HARNESS_HOME: homeOf({}) } });
  assert.equal(ran.status, 3, ran.stdout + ran.stderr);
  assert.match(ran.stdout, /^Run lint in Build: a review session runs no command from the /);
  assert.match(ran.stdout, /has qory\.review_session, so the session reviews the change/);
});

test('probe in a review session: runs no command from the checkout, with or without ' +
  'a run ID', () => {
  // Catches: a probe that runs the targeted command of the change in a review session.
  const dir = lockedCheckout();
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;',
    'exports.add = (a, b) => a - b;'));
  const argv = ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/ac1.test.js'];
  for (const [options, member] of REVIEWS) {
    // With and without qory.run_id in the home; QORY_RUN_ID is set the other way.
    for (const id of ['run_1', null]) {
      const run = verifyRun(dir, { ...options, runId: id });
      run.env.QORY_RUN_ID = id ? '' : 'run_1';
      const got = call(dir, argv, run);
      assert.equal(got.status, 3, `${member} ${id}: ${got.out}`);
      assert.deepEqual(got.lines, ['Run probe in Build: a review session runs no command from ' +
        'the checkout.', `  $QORY_HARNESS_HOME/inputs.json has qory.${member}, so the session ` +
        'reviews the change and runs no code from it.',
      'Checked nothing: the probe could not read its input.']);
    }
  }
  // Started from the plugin folder of this checkout, with QORY_RUN_ID empty, the file of
  // --inputs marks it.
  for (const [options, member] of REVIEWS) {
    const emptied = verifyRun(dir, options);
    const inputs = path.join(emptied.home, 'inputs.json');
    Object.assign(emptied.env, { QORY_RUN_ID: '', QORY_HARNESS_HOME: '' });
    const got = call(dir, [...argv, '--inputs', inputs], emptied);
    assert.equal(got.status, 3, `${member}: ${got.out}`);
    assert.equal(got.lines[1], `  The file of --inputs has qory.${member}, so the session ` +
      'reviews the change and runs no code from it.');
  }
  assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/.reports/runs')), false);
  // A home whose inputs.json has no qory.review_session, as in Build, probes the patch, with
  // step results or without: they mark no review session.
  for (const options of [{ steps: false, review: false }, { review: false }]) {
    const build = verifyRun(dir, { ...options, runId: null });
    const got = call(dir, argv, build);
    assert.equal(got.status, 0, got.out + got.err);
    assert.match(got.lines.at(-1), /^The tests catch the planted fault: /);
  }
});

test('run locked in Verify: a result.json, log or result that is a link, or too large, is read ' +
  'as none', () => {
  // Catches: a link followed out of the step results, and a cause that says a link or a large
  // file is missing.
  const dir = lockedCheckout();
  const lack = 'Report to a member: the step results lack the result of the locked check of ' +
    'ac-1.';
  const other = '  first/ac-1-1 has a result.json that is no regular file of at most 1 MiB, ' +
    'so the check has no result.';
  for (const how of ['link', 'large']) {
    const run = verifyRun(dir);
    stepResults(dir, run.folder);
    const file = path.join(run.folder, 'first/ac-1-1/result.json');
    if (how === 'link') {
      fs.renameSync(file, `${file}.real`);
      fs.symlinkSync(`${file}.real`, file);
    } else {
      fs.writeFileSync(file, `${fs.readFileSync(file, 'utf8')}${' '.repeat(1024 * 1024)}`);
    }
    const got = call(dir, ['run', 'locked', 'ac-1'], run);
    assert.equal(got.status, 1, got.out);
    assert.deepEqual(got.lines.slice(0, 2), [lack, other], how);
    assert.deepEqual([lastRecord(dir).checks[0].no_result, lastRecord(dir).checks[0].result_sha256],
      [true, null]);
  }
  for (const name of ['result', 'log']) {
    const run = verifyRun(dir);
    stepResults(dir, run.folder);
    const file = path.join(run.folder, 'first/ac-1-1', name);
    fs.renameSync(file, `${file}.real`);
    fs.symlinkSync(`${file}.real`, file);
    const got = call(dir, ['run', 'locked', 'ac-1'], run);
    const [entry] = lastRecord(dir).checks;
    if (name === 'result') {
      assert.equal(got.status, 1, got.out);
      assert.equal(got.lines[0], 'Report to a member: the locked check of ac-1 wrote no results ' +
        'to the Result file.');
    } else {
      assert.equal(got.status, 0, got.out);
      assert.equal('log' in entry, false);
    }
  }
});

test('run locked in Verify: a missing or broken source.json exits 3 with its fix first', () => {
  // Catches: results read with no proof of the lock that qory ran.
  const dir = lockedCheckout();
  const lack = 'Report to a member: the step results lack source.json, the lock that qory ran.';
  const broken = '  source.json of the step results is no object with artifact, version, file ' +
    'and sha256, so the lock of their results is unknown.';
  for (const [source, cause] of [[null, '  The step results have no source.json, so the lock ' +
    'of their results is unknown.'], ['{', broken], ['[]', broken], [{ sha256: null }, broken],
  [{ version: '1' }, broken], [{ version: 0 }, broken], [{ sha256: 'F'.repeat(64) }, broken]]) {
    for (const again of [[], ['--second-run']]) {
      const run = verifyRun(dir, { source });
      stepResults(dir, run.folder);
      const got = call(dir, ['run', 'locked', ...again], run);
      assert.equal(got.status, 3, got.out);
      assert.deepEqual(got.lines.slice(0, 2), [lack, cause], JSON.stringify(source));
    }
  }
  // A folder or a link in the place of source.json is no source.json either.
  for (const place of ['folder', 'link']) {
    const run = verifyRun(dir, { source: null });
    const file = path.join(run.folder, 'source.json');
    if (place === 'folder') fs.mkdirSync(file);
    else {
      const good = verifyRun(dir).folder;
      fs.symlinkSync(path.join(good, 'source.json'), file);
    }
    stepResults(dir, run.folder);
    assert.deepEqual(call(dir, ['run', 'locked'], run).lines.slice(0, 2), [lack, broken], place);
  }
  // A source.json of more than 1 MiB is not read, even when it describes the lock.
  const large = verifyRun(dir);
  const file = path.join(large.folder, 'source.json');
  fs.writeFileSync(file, `${fs.readFileSync(file, 'utf8')}${' '.repeat(1024 * 1024)}`);
  stepResults(dir, large.folder);
  assert.deepEqual(call(dir, ['run', 'locked'], large).lines.slice(0, 2), [lack,
    '  source.json of the step results has more than 1 MiB, so the lock of their results is ' +
    'unknown.']);
  // No record is written.
  assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/.reports/runs')), false);
});

test('run locked in Verify: a source.json of another artifact exits 3, and reads no result',
  () => {
    // Catches: the results of another artifact judged as the results of the lock.
    const dir = lockedCheckout();
    for (const [source, cause] of [
      [{ artifact: 'build-plan' }, 'the artifact "build-plan" and the file "acceptance-lock.json"'],
      [{ file: 'lock.json' }, 'the artifact "acceptance-lock" and the file "lock.json"'],
    ]) {
      for (const verb of ['run locked', 'run locked --second-run']) {
        const run = verifyRun(dir, { source });
        stepResults(dir, run.folder);
        const got = call(dir, verb.split(' '), run);
        assert.equal(got.status, 3, got.out);
        assert.deepEqual(got.lines.slice(0, 2), ['Report to a member: the step results are of ' +
          'another artifact than acceptance-lock.', '  source.json of the step results has ' +
          `${cause}, and the lock is acceptance-lock with the file acceptance-lock.json.`]);
      }
    }
    // No record is written.
    assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/.reports/runs')), false);
  });

test('run locked in Verify: reads the lock version that source.json names, by its SHA-256',
  () => {
    // Catches: a reader that takes the newest lock, or the approved one, in the place of the
    // version that qory ran, or bytes other than those of source.json.
    const dir = checkout();
    commitFiles(dir, 'checks', {
      'tests/ac1.test.js': "if (require('../src/a.js').add(2, 2) !== 4) throw new Error('ac-1');\n",
      'tests/ac2.test.js': "if (require('../src/a.js').add(0, 1) !== 1) throw new Error('ac-2');\n",
    });
    const checkOf = (id, file) => ({ criterion: id, path: file,
      command: `node tool/runner.js ${file}` });
    const one = { checks: [checkOf('ac-1', 'tests/ac1.test.js'),
      checkOf('ac-2', 'tests/ac2.test.js')] };
    // Version 2 locks the same criteria version again.
    lockOf(dir, [one, { ...one, commit: 'c'.repeat(40) }]);
    const lockFile = (number) => path.join(dir,
      `.qory/artifacts/acceptance-lock/main/v${number}/acceptance-lock.json`);
    const read = (source) => {
      const run = verifyRun(dir, { source });
      stepResults(dir, run.folder);
      return { run, got: call(dir, ['run', 'locked'], run) };
    };
    // The relock, which source.json names by default, is read.
    const relock = read({});
    assert.equal(relock.got.status, 0, relock.got.out);
    assert.equal(lastRecord(dir).lock, 2);
    // Version 1, which is not the newest, is read when source.json names it.
    const older = read({ version: 1, sha256: sha256(lockFile(1)) });
    assert.equal(older.got.status, 0, older.got.out);
    assert.match(older.got.lines.at(-1), /of acceptance-lock version 1 on /);
    assert.equal(lastRecord(dir).lock, 1);
    // Other bytes than source.json lists, in the artifact folder and in a pull.
    const forged = read({ version: 1, sha256: 'f'.repeat(64) });
    assert.equal(forged.got.status, 3, forged.got.out);
    assert.deepEqual(forged.got.lines.slice(0, 2), ['Report to a member: acceptance-lock ' +
      'version 1 differs from the version that qory ran.', `  The pulled acceptance-lock.json ` +
      `has the SHA-256 ${sha256(lockFile(1)).slice(0, 12)}, and qory ran one with ffffffffffff.`]);
    // A version that index.json lists, and that neither the artifact folder nor its pull has.
    const indexFile = path.join(dir, '.qory/artifacts/index.json');
    const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
    const locks = index.artifacts.find((entry) => entry.type === 'acceptance-lock');
    locks.versions.unshift({ id: 'lock_3', number: 3, writer: { kind: 'run', run_id: 'run_1' },
      files: [] });
    locks.newest_version = 3;
    fs.writeFileSync(indexFile, JSON.stringify(index));
    const absent = read({ version: 3 });
    assert.equal(absent.got.status, 3, absent.got.out);
    assert.deepEqual(absent.got.lines.slice(0, 2), ['Report to a member: the pull of ' +
      'acceptance-lock version 3 has no acceptance-lock.json.', '  qory ran acceptance-lock ' +
      'version 3, and the pull has no regular file acceptance-lock.json of at most 16 MiB.']);
    // A failed pull of that version exits 3 with the pull to run.
    const failed = verifyRun(dir, { source: { version: 3 } });
    stepResults(dir, failed.folder);
    fs.writeFileSync(path.join(failed.home, 'bin', 'qory'), '#!/bin/sh\n' +
      `[ "$4" = --version ] && exit 1\necho '${path.join(dir, '.qory/artifacts')}'\n`,
    { mode: 0o755 });
    const pullFailed = call(dir, ['run', 'locked'], failed);
    assert.equal(pullFailed.status, 3, pullFailed.out);
    assert.deepEqual(pullFailed.lines.slice(0, 2), ['Run `qory artifact pull acceptance-lock ' +
      '--version 3`, then run locked again.', '  The pull exited with 1.']);
    // A pull reads the version that the artifact folder lacks.
    const served = path.join(tmp, `served-${files += 1}`);
    fs.cpSync(path.join(dir, '.qory/artifacts'), served, { recursive: true });
    const pulled = verifyRun(dir, { source: { version: 1, sha256: sha256(lockFile(1)) } });
    stepResults(dir, pulled.folder);
    fs.writeFileSync(path.join(pulled.home, 'bin', 'qory'), '#!/bin/sh\n' +
      `[ "$4" = --version ] && echo '${served}' && exit 0\n` +
      `echo '${path.join(dir, '.qory/artifacts')}'\n`, { mode: 0o755 });
    fs.renameSync(lockFile(1), `${lockFile(1)}.gone`);
    const fromPull = call(dir, ['run', 'locked'], pulled);
    assert.equal(fromPull.status, 0, fromPull.out + fromPull.err);
    assert.equal(lastRecord(dir).lock, 1);
    // A pull reads it too when the artifact folder has other bytes.
    fs.writeFileSync(lockFile(1), `${fs.readFileSync(`${lockFile(1)}.gone`, 'utf8')} `);
    const otherBytes = call(dir, ['run', 'locked'], pulled);
    fs.renameSync(`${lockFile(1)}.gone`, lockFile(1));
    assert.equal(otherBytes.status, 0, otherBytes.out + otherBytes.err);
    assert.equal(lastRecord(dir).lock, 1);
  });

test('run locked in Verify: the limit of a check is the minutes of its step in the lock', () => {
  // Catches: the limit of qory.yaml in the timeout line or the record, which qory did not run
  // the step with, and a fix that names a setting that the session cannot change.
  const timeout = { 'ac-1-1': { exit: null, signal: 15, timed_out: true } };
  for (const [minutes, cause, limit] of [
    [7, 'the 7 minutes that the lock gives its step', [7, 'step_manifest']]]) {
    const dir = lockedCheckout({ keep: [], minutes });
    const got = inVerify(dir, timeout);
    assert.equal(got.status, 1, got.out);
    assert.deepEqual(got.lines.slice(0, 2), ['Make the code that the locked check of ac-1 runs ' +
      'faster, or report to a member.', `  The locked check of ac-1 ran past ${cause}, and ` +
      'qory stopped it.'], String(minutes));
    const record = lastRecord(dir);
    assert.deepEqual([record.limit_minutes, record.limit_source], limit, String(minutes));
  }
});

test('run locked --second-run in Verify: judges the second results, and makes no copy', () => {
  // Catches: the copy and a run in the session, or the first results read twice.
  const { dir } = againCheckout({ keep: [] });
  commitFiles(dir, 'plant', { 'checks/runner-settings': 'pass\n' });
  const run = verifyRun(dir);
  stepResults(dir, run.folder, 'first');
  stepResults(dir, run.folder, 'second', { 'ac-1-1': { exit: 1, result: junitOf(1, 1) } });
  const first = call(dir, ['run', 'locked'], run);
  assert.equal(first.status, 0, first.out);
  const got = call(dir, ['run', 'locked', '--second-run'], run);
  assert.equal(got.status, 0, got.out);
  assert.equal(got.lines[0],
    'Put back checks/runner-settings: it changes the result of locked check ac-1.');
  assert.match(got.lines.at(-1),
    /^Ran 1 locked check again on [0-9a-f]{12} with 1 file put back: 0 same, 1 different\.$/);
  const [entry] = lastRecord(dir).checks;
  assert.deepEqual([entry.ran, entry.step, entry.state, entry.result_sha256], [true, 'ac-1-1',
    'red', sha256(path.join(run.folder, 'second/ac-1-1/result.json'))]);
  assert.deepEqual(folders(dir)[0].files.map((one) => one.path), ['checks/runner-settings']);
  assert.deepEqual(copies(), []);
  // A second result that qory stopped, or that is missing, is no result, and no difference.
  const stop = 'Restore checks/.gitattributes, then run Verify again.';
  for (const [change, line] of [[{ state: 'stopped', stop, exit: null }, stop],
    [null, 'Report to a member: the step results lack the result of the locked check of ' +
      'ac-1.']]) {
    const later = verifyRun(dir);
    stepResults(dir, later.folder, 'first');
    stepResults(dir, later.folder, 'second', { 'ac-1-1': change });
    assert.equal(call(dir, ['run', 'locked'], later).status, 0);
    const none = call(dir, ['run', 'locked', '--second-run'], later);
    assert.equal(none.status, 1, none.out);
    assert.equal(none.lines[0], line);
    assert.match(none.lines.at(-1), /: 0 same, 0 different, 1 with no result\.$/);
  }
  // A check that put_back.steps does not list does not run again.
  const unlisted = againCheckout({ keep: [], more: { 'checks/other.test.js': LOGIN_CHECK },
    checks: [{ criterion: 'ac-1', path: 'checks/login.test.js',
      command: 'node tool/runner.js checks/login.test.js' }, { criterion: 'ac-2',
      path: 'checks/other.test.js', command: 'node tool/runner.js checks/other.test.js' }] }).dir;
  const lock = path.join(unlisted, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  const data = JSON.parse(fs.readFileSync(lock, 'utf8'));
  data.step_manifest.put_back.steps = ['ac-2-1'];
  fs.writeFileSync(lock, JSON.stringify(data));
  const quiet = verifyRun(unlisted);
  stepResults(unlisted, quiet.folder, 'first');
  stepResults(unlisted, quiet.folder, 'second', { 'ac-1-1': null });
  assert.equal(call(unlisted, ['run', 'locked'], quiet).status, 0);
  const skipped = call(unlisted, ['run', 'locked', '--second-run'], quiet);
  assert.equal(skipped.status, 0, skipped.out);
  assert.match(skipped.lines.at(-1), /^Ran 1 locked check again on [0-9a-f]{12} with 0 files /);
  assert.deepEqual(lastRecord(unlisted).checks.map((one) => [one.ran, one.step, one.binary,
    one.tree_config]), [[false, 'ac-1-1', [], []], [true, 'ac-2-1', [], []]]);
  // With no file put back, a second result that differs is still the finding.
  const flaky = againCheckout({ keep: [] }).dir;
  const twin = verifyRun(flaky);
  stepResults(flaky, twin.folder, 'first');
  stepResults(flaky, twin.folder, 'second', { 'ac-1-1': { exit: 1, result: junitOf(1, 1) } });
  assert.equal(call(flaky, ['run', 'locked'], twin).status, 0);
  const differs = call(flaky, ['run', 'locked', '--second-run'], twin);
  assert.equal(differs.status, 0, differs.out);
  assert.equal(differs.lines[0],
    'Put back the files beside locked check ac-1: they change its result.');
  assert.match(differs.lines.at(-1), /with 0 files put back: 0 same, 1 different\.$/);
});

test('run locked --second-run in Verify: a failed install of the second run has no result',
  () => {
    // Catches: a second run whose install failed, compared as a result that differs.
    const { dir } = againCheckout({ keep: [], install: INSTALL });
    const run = verifyRun(dir);
    stepResults(dir, run.folder, 'first', { 'ac-1-1': { install: [ranInstall()] } });
    stepResults(dir, run.folder, 'second', { 'ac-1-1': uninstalled([ranInstall({ exit: 1 })]) });
    const first = call(dir, ['run', 'locked'], run);
    assert.equal(first.status, 0, first.out);
    const got = call(dir, ['run', 'locked', '--second-run'], run);
    assert.equal(got.status, 1, got.out);
    assert.equal(got.lines[0], 'Read the install log of ac-1, fix why the dependencies did not ' +
      'install, then verify again.');
    assert.match(got.lines.at(-1), /: 0 same, 0 different, 1 with no result\.$/);
    const [entry] = lastRecord(dir).checks;
    assert.deepEqual([entry.state, entry.no_result, entry.install_failed], ['red', true, true]);
  });

test('run locked in Verify: reads no build plan, and takes each Result file from the lock',
  () => {
    // Catches: a read of the build plan, which the start of Verify lacks.
    const dir = lockedCheckout({ keep: [], buildPlan: 4, resultFile: 'out/step.xml' }, null);
    assert.deepEqual(fs.readdirSync(path.join(dir, '.qory/artifacts')).sort(),
      ['acceptance-lock', 'index.json']);
    const green = inVerify(dir, {});
    assert.equal(green.status, 0, green.out + green.err);
    assert.match(green.lines.at(-1), /^Ran 1 locked check of acceptance-lock version 1 on /);
    assert.deepEqual([lastRecord(dir).state, lastRecord(dir).build_plan], ['green', 4]);
    // An untracked Result file of a step is output of a check, not a change.
    write(dir, 'out/step.xml', junitOf());
    assert.equal(inVerify(dir, {}).status, 0);
    assert.equal(lastRecord(dir).clean, true);
    // A folder of start artifacts with no build plan reads none either.
    const start = path.join(tmp, `start-${files}`);
    fs.mkdirSync(path.join(start, 'acceptance-criteria'), { recursive: true });
    const pinned = verifyRun(dir, { start });
    stepResults(dir, pinned.folder, 'first');
    const inStart = call(dir, ['run', 'locked', 'ac-1'], pinned);
    assert.equal(inStart.status, 0, inStart.out + inStart.err);
    assert.equal(lastRecord(dir).build_plan, 4);
    const red = inVerify(dir, { 'ac-1-1': { result: null } });
    assert.equal(red.status, 1, red.out + red.err);
    assert.deepEqual(red.lines.slice(0, 2), ['Report to a member: the locked check of ac-1 ' +
      'wrote no results to the Result file.', '  out/step.xml is the Result file of the step, ' +
      'so no test counts.']);
  });

test('run locked --second-run in Verify: reads no build plan', () => {
  // Catches: a read of the build plan, which the start of Verify lacks.
  for (const [second, status, last] of [[{}, 0, /: 1 same, 0 different\.$/],
    [{ 'ac-1-1': { exit: 1, result: junitOf(1, 1) } }, 0, /: 0 same, 1 different\.$/]]) {
    const { dir } = againCheckout({ plan: null, keep: [] });
    assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/build-plan')), false);
    const run = verifyRun(dir);
    stepResults(dir, run.folder, 'first');
    stepResults(dir, run.folder, 'second', second);
    const first = call(dir, ['run', 'locked'], run);
    assert.equal(first.status, 0, first.out + first.err);
    const got = call(dir, ['run', 'locked', '--second-run'], run);
    assert.equal(got.status, status, got.out + got.err);
    assert.match(got.lines.at(-1), last);
    assert.equal(lastRecord(dir).build_plan, 1);
  }
});

// ---- scope and freeze with --inputs ----------------------------------------------------

const IDENT = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
// The lines after the last finding on a committed path outside the scope, as printed.
const REPORT = '  If the path is in a frozen or pushed commit, report to a member.';
const EXAMPLE = ['  For example: git reset --soft <c>, git restore -s <c> -SW -- <path>, commit',
  '  (<c>: before the path).'];
const CONTEXT = [...EXAMPLE, REPORT];

test('scope and freeze with --inputs: a step after a frozen step passes, a committed path outside the plan fails', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const inputs = started(dir, start);
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const first = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs]);
  assert.equal(first.status, 0, first.out);
  // qory.yaml is a file of d-2 only; src/a.js is in a commit since the start commit, and a
  // file of d-1, which comes before d-2 in the build plan.
  write(dir, 'qory.yaml', 'harness: {modules: []}\n');
  const checked = call(dir, ['scope', 'deliverable:d-2', '--inputs', inputs]);
  assert.equal(checked.status, 0, checked.out);
  assert.deepEqual(checked.lines, ['Passed: 2 changed paths in the files of d-2 (commits: d-1 and d-2), 1 commit with no key.']);
  assert.ok(checked.lines[0].length <= 100);
  // An empty start_commits, a run with no work branch, gives no start commit: with --base,
  // the step judges each committed path, as without --inputs, so src/a.js is outside d-2.
  // Catches: the Files of earlier steps taken for a base that the agent gave.
  const branchless = inputsFile({ qory: { harness_extensions: {}, start_commits: [],
    start_artifacts: '' } });
  assert.equal(call(dir, ['scope', 'deliverable:d-2', '--inputs', branchless, '--base',
    start]).status, 0);
  const second = call(dir, ['freeze', 'deliverable:d-2', '--inputs', inputs]);
  assert.equal(second.status, 0, second.out);
  assert.equal(sh(dir, 'rev-list', '--count', `${start}..HEAD`), '2');
  const since = `since ${start.slice(0, 12)} for keys: 0 findings.`;
  const both = 'the files of d-2 (commits: d-1 and d-2)';
  // A path that is changed now is judged by the step: src/a.js is no file of d-2.
  write(dir, 'src/a.js', 'exports.add = (a, b) => a - b;\n');
  const again = call(dir, ['scope', 'deliverable:d-2', '--inputs', inputs]);
  assert.equal(again.status, 0, again.out);
  assert.equal(again.lines[0], 'Undo the change to "src/a.js", or end the step as failed: it is outside the scope.');
  assert.equal(again.lines[1], '  The scope is the files of d-2, which build plan version 1 lists as qory.yaml, hooks/.');
  assert.deepEqual(again.lines.slice(-2), [`Scanned 2 commits ${since}`,
    `Checked 2 changed paths against ${both}: 1 outside.`]);
  sh(dir, 'checkout', '--', 'src/a.js');
  // A committed path outside the whole plan fails, for a step too.
  commitFiles(dir, 'docs', { 'docs/x.md': 'x\n' });
  for (const verb of ['scope', 'freeze']) {
    const got = call(dir, [verb, 'deliverable:d-2', '--inputs', inputs]);
    assert.equal(got.status, 0, `${verb}: ${got.out}`);
    assert.equal(got.lines[0], 'Take "docs/x.md" out of the commits since the base: it is outside the files of d-1 and d-2.');
    assert.deepEqual(got.lines.slice(1, 4), CONTEXT);
    assert.equal(got.lines[4], '  The scope is the files of d-1 and d-2, which build plan version 1 lists as:');
    assert.equal(got.lines[5], '  src/a.js, lib/, qory.yaml, hooks/.');
    // Every path is in a commit.
    assert.equal(got.lines.at(-1), verb === 'scope'
      ? 'Checked 3 changed paths against the files of d-1 and d-2: 1 outside.'
      : 'Froze nothing: 1 changed path is outside the files of d-1 and d-2.');
    if (verb === 'scope') assert.equal(got.lines.at(-2), `Scanned 3 commits ${since}`);
    assert.ok(got.lines[0].length <= 100);
  }
  // An uncommitted path outside the step keeps the words of the step beside the committed one.
  // Each finding has the lines of its scope: the step for the change, the commits for the
  // committed path.
  write(dir, 'src/b.js', 'exports.b = 1;\n');
  const mixed = call(dir, ['scope', 'deliverable:d-2', '--inputs', inputs]);
  assert.deepEqual(mixed.lines.slice(-2), [`Scanned 3 commits ${since}`,
    `Checked 4 changed paths against ${both}: 2 outside.`]);
  assert.deepEqual(mixed.lines.slice(0, 8), [
    'Undo the change to "src/b.js", or end the step as failed: it is outside the scope.',
    '  The scope is the files of d-2, which build plan version 1 lists as qory.yaml, hooks/.',
    'Take "docs/x.md" out of the commits since the base: it is outside the files of d-1 and d-2.',
    ...CONTEXT,
    '  The scope is the files of d-1 and d-2, which build plan version 1 lists as:',
    '  src/a.js, lib/, qory.yaml, hooks/.']);
  assert.equal(call(dir, ['freeze', 'deliverable:d-2', '--inputs', inputs]).lines.at(-1),
    'Froze nothing: 2 changed paths are outside the files of d-2.');
});

test('scope and freeze: a later pass of d-1 takes the commit of d-2 that its session froze', () => {
  // Catches: a deliverable that no later pass can repair once a deliverable after it is frozen.
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const inputs = started(dir, start);
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  assert.equal(call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs]).status, 0);
  write(dir, 'qory.yaml', 'harness: {modules: []}\n');
  assert.equal(call(dir, ['freeze', 'deliverable:d-2', '--inputs', inputs]).status, 0);
  const base = sh(dir, 'rev-parse', 'HEAD');
  const row = (id, pass, state, session) => ({ id: `deliverable:${id}`, pass, run: 'r', session,
    kind: 'deliverable', workflow: 'implement-plan', inputs: 'a'.repeat(64), state, base,
    ...(state === 'done' ? { commit: base, ended_at: '2026-11-15T10:00:00Z' } : {}),
    attempts: [], replays: 0, started_at: '2026-11-15T10:00:00Z' });
  const ledger = (session, between = []) => write(dir,
    '.qory/artifacts/.reports/build-ledger.json', JSON.stringify({ steps: [
      row('d-1', 1, 'done', 2), row('d-2', 1, 'done', session), ...between,
      row('d-1', 2, 'running', 2)], escalations: [] }));
  write(dir, 'src/a.js', 'exports.add = (a, b) => a + b + 0;\n');
  // A deliverable that another session froze is no commit of this one.
  ledger(1);
  assert.match(call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs]).lines[0],
    /^Take "qory\.yaml" out of the commits since the base/);
  ledger(2);
  const checked = call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs]);
  assert.equal(checked.lines.at(-1), 'Passed: 2 changed paths in the files of d-1 (commits: d-1 ' +
    'and d-2), 2 commits with no key.');
  // A fix has the files of every deliverable, so its commit may have a file of d-2.
  const fix = { ...row('d-2', 1, 'done', 2), id: 'fix:f1', kind: 'fix' };
  ledger(1, [fix]);
  assert.deepEqual(call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs]).lines.at(-1),
    checked.lines.at(-1));
  ledger(2);
  // The pass itself still changes only the Files of d-1.
  write(dir, 'qory.yaml', 'harness: {}\n');
  assert.match(call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs]).lines[0],
    /^Undo the change to "qory\.yaml"/);
  sh(dir, 'checkout', '--', 'qory.yaml');
  const frozen = call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs]);
  assert.doesNotMatch(frozen.lines.at(-1), /^Froze n/, frozen.out);
  assert.equal(sh(dir, 'rev-list', '--count', `${start}..HEAD`), '3');
});

test('scope and freeze with --inputs: a commit in d-1 with a file of d-2 is refused, and d-2 takes it', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const inputs = started(dir, start);
  commitFiles(dir, 'settings', { 'qory.yaml': 'harness: {modules: []}\n' });
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const head = sh(dir, 'rev-parse', 'HEAD');
  for (const verb of ['scope', 'freeze']) {
    const got = call(dir, [verb, 'deliverable:d-1', '--inputs', inputs]);
    assert.equal(got.status, 0, `${verb}: ${got.out}`);
    assert.equal(got.lines[0], 'Take "qory.yaml" out of the commits since the base: it is outside the files of d-1.');
    assert.deepEqual(got.lines.slice(1, 4), CONTEXT);
    assert.equal(got.lines[4], '  The scope is the files of d-1, which build plan version 1 lists as src/a.js, lib/.');
  }
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  // d-2 comes after d-1: its commits may hold the files of both.
  answered(call(dir, ['scope', 'deliverable:d-2', '--inputs', inputs]));
  sh(dir, 'checkout', '--', 'src/a.js');
  const later = call(dir, ['scope', 'deliverable:d-2', '--inputs', inputs]);
  assert.equal(later.status, 0, later.out);
  assert.equal(later.lines[0], 'Passed: 1 changed path in the files of d-1 and d-2, 1 commit with no key.');
});

test('scope and freeze without --inputs: the step judges every changed path, committed or not', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  assert.equal(call(dir, ['freeze', 'deliverable:d-1', '--base', start]).status, 0);
  write(dir, 'qory.yaml', 'harness: {modules: []}\n');
  for (const verb of ['scope', 'freeze']) {
    const got = call(dir, [verb, 'deliverable:d-2', '--base', start]);
    assert.equal(got.status, 0, `${verb}: ${got.out}`);
    assert.equal(got.lines[0], 'Take "src/a.js" out of the commits since the base: it is outside the scope.');
    assert.deepEqual(got.lines.slice(1, 4), CONTEXT);
    assert.equal(got.lines[4], '  The scope is the files of d-2, which build plan version 1 lists as qory.yaml, hooks/.');
  }
  assert.deepEqual(call(dir, ['scope', 'deliverable:d-2', '--base', start]).lines.slice(-2),
    [`Scanned 1 commit since ${start.slice(0, 12)} for keys: 0 findings.`,
      'Checked 2 changed paths against the files of d-2: 1 outside.']);
  assert.equal(call(dir, ['scope', 'fix:f1', '--base', start]).status, 0);
});

test('scope --plan: a ref under refs/replace changes no commit, path or key that the check reads', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const tree = sh(dir, 'rev-parse', 'HEAD^{tree}');
  const bad = commitFiles(dir, 'bad', { evil: `token=${TOKEN}\n` });
  sh(dir, ...IDENT, 'commit', '-q', '--allow-empty', '-m', 'second');
  const head = sh(dir, 'rev-parse', 'HEAD');
  // Two commits with the tree of the start commit, in place of the two commits of the agent.
  const first = sh(dir, ...IDENT, 'commit-tree', tree, '-p', start, '-m', 'bad');
  const second = sh(dir, ...IDENT, 'commit-tree', tree, '-p', first, '-m', 'second');
  sh(dir, 'replace', bad, first);
  sh(dir, 'replace', head, second);
  fs.rmSync(path.join(dir, 'evil'));
  sh(dir, 'read-tree', 'HEAD');
  // git without --no-replace-objects reads the replaced commits: no path and no key.
  assert.equal(sh(dir, 'log', '--format=', '--name-only', `${start}..HEAD`), '');
  for (const verb of ['scope', 'freeze']) {
    const got = call(dir, [verb, '--plan', '--base', start]);
    assert.equal(got.status, 1, `${verb}: ${got.out}`);
    assert.ok(got.lines.some((line) => /^Undo the change to "evil": it is outside the scope\.$/.test(line)), got.out);
    // freeze stops at the path before it scans; scope scans too.
    if (verb === 'scope') {
      assert.ok(got.lines.some((line) => /^Rewrite commit [0-9a-f]{12} without a key in "evil", line 1/.test(line)), got.out);
    }
    assert.ok(!got.out.includes(TOKEN));
  }
});

test('scope --plan: a path that only a merge commit adds is outside', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const main = sh(dir, 'rev-parse', '--abbrev-ref', 'HEAD');
  sh(dir, 'checkout', '-q', '-b', 'side');
  commitFiles(dir, 'side', { 'lib/s.txt': 's\n' });
  sh(dir, 'checkout', '-q', main);
  commitFiles(dir, 'main', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  sh(dir, ...IDENT, 'merge', '-q', '--no-ff', '--no-commit', 'side');
  write(dir, 'evil_in_merge', 'x\n');
  sh(dir, 'add', 'evil_in_merge');
  sh(dir, ...IDENT, 'commit', '-q', '-m', 'merge');
  // Only the merge commit has the path: both parents have a path of the plan only.
  assert.equal(sh(dir, 'log', '--format=', '--name-only', `${start}..HEAD`).includes('evil_in_merge'), false);
  const got = call(dir, ['scope', '--plan', '--base', start]);
  assert.equal(got.status, 1, got.out);
  assert.equal(got.lines[0], 'Take "evil_in_merge" out of the commits since the base: it is outside the scope.');
  assert.match(got.lines.at(-1), /^Checked 3 changed paths against the files of the build plan: 1 outside\./);
});

// recordingGit returns the environment of a git on PATH that appends "<LC_ALL>|<LANGUAGE>" of
// each call to log, then runs the real git.
function recordingGit(log) {
  count += 1;
  const real = childProcess.execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const bin = path.join(tmp, `recording-${count}`);
  write(bin, 'git', `#!/bin/sh\nprintf '%s|%s\\n' "$LC_ALL" "\${LANGUAGE-unset}" >> '${log}'\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  return { PATH: `${bin}${path.delimiter}${process.env.PATH}` };
}

test('git runs with LC_ALL=C and no LANGUAGE, so that its lines are in English in any locale', () => {
  const dir = checkout();
  const log = path.join(tmp, `locale-${count}.log`);
  const env = { ...recordingGit(log), LC_ALL: 'de_DE.UTF-8', LANGUAGE: 'de', LANG: 'de_DE.UTF-8' };
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  assert.equal(call(dir, ['scope', 'deliverable:d-1'], { env }).status, 0);
  assert.equal(call(dir, ['freeze', 'deliverable:d-1'], { env }).status, 0);
  const seen = new Set(fs.readFileSync(log, 'utf8').split('\n').filter(Boolean));
  assert.deepEqual([...seen], ['C|unset']);
});

test('scope --plan: diff.ignoreSubmodules in the config of the checkout leaves no committed repository out', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  commitIndex(dir, Buffer.from(`160000 ${start}\tevilsub\0`), 'sub');
  sh(dir, 'config', 'diff.ignoreSubmodules', 'all');
  assert.equal(sh(dir, 'log', '--format=', '--name-only', `${start}..HEAD`), '');
  const got = call(dir, ['scope', '--plan', '--base', start]);
  assert.equal(got.status, 1, got.out);
  assert.equal(got.lines[0], 'Undo the change to "evilsub": it is outside the scope.');
  assert.ok(got.lines.some((line) => /^Rewrite commit [0-9a-f]{12} without the repository "evilsub": scope scans no repository\.$/.test(line)), got.out);
});

// movedSub commits in dir the submodule name with ignore = all in file, .gitmodules or
// .git/config, then a commit that moves it, and returns the two commits as [from, to]. Its
// folder is empty, as in a clone with no submodule checked out, which git counts as no change.
function movedSub(dir, name, file = '.gitmodules') {
  const entry = (digit) => Buffer.from(`160000 ${digit.repeat(40)}\t${name}\0`);
  const set = (where, key, value) => sh(dir, 'config', '-f', path.join(dir, where),
    `submodule.${name}.${key}`, value);
  set('.gitmodules', 'path', name);
  set('.gitmodules', 'url', 'https://example.com/sub.git');
  set(file, 'ignore', 'all');
  sh(dir, 'add', '.gitmodules');
  fs.mkdirSync(path.join(dir, name), { recursive: true });
  commitIndex(dir, entry('1'), 'sub');
  const from = sh(dir, 'rev-parse', 'HEAD');
  commitIndex(dir, entry('2'), 'move sub');
  assert.equal(sh(dir, 'diff', '--name-only', from, 'HEAD'), '', 'git lists the submodule');
  return [from, sh(dir, 'rev-parse', 'HEAD')];
}

// Catches a call of git that lists changed paths with the ignore setting of a submodule.
test('a moved submodule with ignore = all is a changed path of each check', () => {
  const git = require(path.join(SKILL, 'lib/git.cjs'));
  for (const file of ['.gitmodules', '.git/config']) {
    const dir = checkout();
    const [from, to] = movedSub(dir, 'sub', file);
    const tree = sh(dir, 'rev-parse', `${from}^{tree}`);
    const merge = { start: from, draft: from, tip: from, unfinished: new Set() };
    assert.deepEqual(git.changedSince(LIB.Missing, dir, ENV, from, to), ['sub'], file);
    assert.deepEqual(git.changedSince(LIB.Missing, dir, ENV, from, to, undefined, merge), ['sub'], file);
    assert.deepEqual(git.treeChanges(LIB.Missing, dir, ENV, tree, to), ['sub'], file);
    assert.deepEqual(git.resolved(LIB.Missing, { top: dir, commit: to, untracked: new Set() }, ENV,
      merge), ['sub'], file);
    // The scope check of qory's push, and its scan of each commit.
    const got = call(dir, ['scope', '--plan', '--base', from]);
    assert.equal(got.status, 1, got.out);
    assert.equal(got.lines[0], 'Take "sub" out of the commits since the base: it is outside the scope.');
    assert.ok(got.lines.some((line) => /^Rewrite commit [0-9a-f]{12} without the repository "sub": /
      .test(line)), got.out);
    const patch = call(dir, ['diff', '--from', from]);
    assert.match(patch.lines[0], /: 1 file changed, /);
    assert.match(fs.readFileSync(path.join(dir, /^Read (.*)\.$/.exec(patch.lines[1])[1]), 'utf8'),
      /^\+Subproject commit 2{40}$/m);
    const back = call(dir, ['revert-attempt', '--base', from]);
    assert.equal(back.status, 3, back.out);
    assert.equal(back.lines[1], '  "sub" is a submodule in HEAD or in the base.');
    // The files of the whole change, and of a step, that decide which screens need a film.
    const facts = require(path.join(SKILL, 'verbs/screens.cjs')).facts(LIB);
    const io = { cwd: dir, env: ENV, plugin: OUTSIDE };
    const shown = (entries) => entries.map((one) => one.shown);
    assert.deepEqual(shown(facts.changedEntries(io, null, [{ base: from }], [], 'film')), ['sub'],
      file);
    assert.deepEqual(shown(facts.rowEntries(io, { base: from, commit: to }, 'film')), ['sub'], file);
    // The paths that film pages puts back.
    sh(dir, 'init', '-q', 'sub');
    sh(path.join(dir, 'sub'), '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q',
      '--allow-empty', '-m', 'one');
    const { changes } = require(path.join(SKILL, 'lib/restore.cjs'))(LIB);
    assert.deepEqual([...changes(ENV, dir, path.join(dir, '.qory/artifacts'), false).keys()], ['sub'], file);
  }
});

// Catches a tree of the checkout that git add leaves a moved submodule out of.
test('freeze and diff --uncommitted: a moved submodule with ignore = all is in the change', () => {
  const dir = checkout();
  const [, start] = movedSub(dir, 'lib/sub');
  const sub = path.join(dir, 'lib/sub');
  sh(dir, 'init', '-q', 'lib/sub');
  sh(sub, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'one');
  const patch = call(dir, ['diff', '--from', start, '--uncommitted']);
  assert.match(patch.lines[0], /: 1 file changed, /);
  assert.ok(fs.readFileSync(path.join(dir, /^Read (.*)\.$/.exec(patch.lines[1])[1]), 'utf8')
    .includes(`\n+Subproject commit ${sh(sub, 'rev-parse', 'HEAD')}\n`));
  // The refusal is the one that the submodule gets with no ignore setting, also beside a file.
  const freeze = () => {
    const got = call(dir, ['freeze', 'deliverable:d-1']);
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), start);
    return got.lines;
  };
  const hidden = freeze();
  assert.equal(hidden[0], 'Remove the repository "lib/sub" from the change, or end the step as failed.');
  assert.equal(hidden.at(-1), 'Froze nothing: the change has 1 repository.');
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  assert.deepEqual(freeze(), hidden);
  sh(dir, 'config', 'submodule.lib/sub.ignore', 'none');
  assert.deepEqual(freeze(), hidden);
});

test('run locked --second-run: a moved submodule with ignore = all is in the record', () => {
  const { dir } = againCheckout();
  const [from] = movedSub(dir, 'checks/sub');
  moveLock(dir, from);
  twice(dir);
  assert.equal(folders(dir)[0].files.find((one) => one.path === 'checks/sub').status, 'M');
});

test('scope --base: the id of an annotated tag is no commit, so it is no base', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  sh(dir, ...IDENT, 'tag', '-a', '-m', 'start', 'begin');
  const tag = sh(dir, 'rev-parse', 'begin');
  assert.notEqual(tag, start);
  assert.equal(require(path.join(SKILL, 'lib/git.cjs')).resolve(dir, {}, tag), null);
  const got = call(dir, ['scope', 'deliverable:d-1', '--base', tag]);
  assert.equal(got.status, 3, got.out);
  assert.equal(got.lines[0], 'Give --base a commit that HEAD descends from.');
  assert.equal(call(dir, ['scope', 'deliverable:d-1', '--base', start]).status, 0);
});

test('freeze: a git that prints no lines for a changed file with content is a finding, not a pass', () => {
  const dir = checkout();
  count += 1;
  const real = childProcess.execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const bin = path.join(tmp, `silent-${count}`);
  // The diff of two blobs, which the scan runs with -U0, prints nothing.
  write(bin, 'git', `#!/bin/sh\nfor arg in "$@"; do [ "$arg" = -U0 ] && exit 0; done\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  const head = sh(dir, 'rev-parse', 'HEAD');
  const got = call(dir, ['freeze', 'deliverable:d-1'], { env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` } });
  assert.equal(got.status, 0, got.out);
  assert.ok(got.out.includes('Remove "src/a.js" from the change, or make it smaller.\n  git showed no ' +
    'lines of "src/a.js" to scan.'), got.out);
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
});

test('scope --plan and freeze --plan: a graft in .git/info/grafts hides no commit', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  commitFiles(dir, 'evil', { 'docs/evil.md': `token=${TOKEN}\n` });
  sh(dir, 'rm', '-q', 'docs/evil.md');
  sh(dir, ...IDENT, 'commit', '-q', '-m', 'remove');
  const head = commitFiles(dir, 'step', { 'lib/x.js': 'exports.x = 1;\n' });
  // git then reads head as a child of the start commit, without the commit of the key.
  write(dir, '.git/info/grafts', `${head} ${start}\n`);
  assert.equal(sh(dir, 'log', '--format=', '--name-only', `${start}..HEAD`), 'lib/x.js');
  const inputs = started(dir, start);
  for (const verb of ['scope', 'freeze']) {
    const got = call(dir, [verb, '--plan', '--inputs', inputs]);
    assert.equal(got.status, 1, `${verb}: ${got.out}`);
    assert.equal(got.lines[0], 'Take "docs/evil.md" out of the commits since the base: it is outside the scope.');
    assert.ok(!got.out.includes(TOKEN));
  }
});

test('git runs with no replace objects, no grafts and no commit graph in every call', () => {
  const dir = checkout();
  count += 1;
  const real = childProcess.execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const bin = path.join(tmp, `flags-${count}`);
  const log = path.join(tmp, `flags-${count}.log`);
  const fields = '"$GIT_GRAFT_FILE" "$GIT_ATTR_NOSYSTEM" "$*"';
  write(bin, 'git', `#!/bin/sh\nprintf '%s|%s|%s\\n' ${fields} >> '${log}'\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  const start = sh(dir, 'rev-parse', 'HEAD');
  commitFiles(dir, 'step', { 'lib/x.js': 'exports.x = 1;\n' });
  const env = { PATH: `${bin}${path.delimiter}${process.env.PATH}`, GIT_GRAFT_FILE: path.join(tmp, 'grafts') };
  assert.equal(call(dir, ['scope', '--plan', '--base', start], { env }).status, 0);
  const calls = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
  assert.ok(calls.length > 3);
  for (const line of calls) {
    assert.match(line, /^\/dev\/null\|1\|--no-replace-objects -C /, line);
    assert.ok(line.includes('core.commitGraph=false'), line);
    // Catches: an attributes file outside the repository read, such as the system one.
    assert.ok(line.includes('core.attributesFile=/dev/null'), line);
  }
});

test('scope prints no line over 100 characters, for the longest names and words', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const inputs = started(dir, start);
  write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
  assert.equal(call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs]).status, 0);
  write(dir, 'qory.yaml', 'harness: {modules: []}\n');
  assert.equal(call(dir, ['freeze', 'deliverable:d-2', '--inputs', inputs]).status, 0);
  // A committed file with a key, and a file that is changed now, each with a name of 80 characters.
  const long = (head) => `${head}/${'n'.repeat(80 - head.length - 4)}.txt`;
  commitFiles(dir, 'long', { [long('docs')]: `token=${TOKEN}\n` });
  write(dir, long('tmp'), 'x\n');
  write(dir, 'src/a.js', 'exports.add = (a, b) => a - b;\n');
  for (const argv of [['scope', 'deliverable:d-2'], ['freeze', 'deliverable:d-2'], ['scope', '--plan'], ['scope', 'fix:f1']]) {
    const got = call(dir, [...argv, '--inputs', inputs]);
    assert.equal(got.status, argv[1] === '--plan' ? 1 : 0,
      `${argv.join(' ')}: ${got.out}`);
    assert.ok(got.lines.length >= 4, got.out);
    for (const line of got.lines) assert.ok(line.length <= 100, `${argv.join(' ')}: ${line.length}: ${line}`);
  }
  const got = call(dir, ['scope', 'deliverable:d-2', '--inputs', inputs]);
  assert.ok(got.lines.some((line) => /^Rewrite commit [0-9a-f]{12} without a key in "docs\/n+\.\.\."/.test(line)), got.out);
  assert.ok(got.lines.some((line) => /^Take "docs\/n+\.\.\." out of the commits since the base: it is outside the files of d-1 and d-2\.$/.test(line)), got.out);
  assert.equal(got.lines.at(-1), 'Checked 4 changed paths against the files of d-2 (commits: d-1 and d-2): 3 outside.');
});

test('scope: the example line of a committed path leaves the path out, and scope then passes', () => {
  assert.ok(CONTEXT.every((line) => line.length <= 100));
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const inputs = started(dir, start);
  commitFiles(dir, 'step', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  // qory.yaml is in the start commit: the commit outside the step changes it.
  const before = fs.readFileSync(path.join(dir, 'qory.yaml'), 'utf8');
  commitFiles(dir, 'wrong', { 'hooks/x.js': 'exports.x = 1;\n', 'src/b.js': 'exports.b = 1;\n',
    'qory.yaml': 'harness: {modules: []}\n' });
  const red = call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs]);
  assert.equal(red.status, 0, red.out);
  assert.ok(red.out.includes(CONTEXT.join('\n')), red.out);
  // The line: git reset --soft <c>, git restore -s <c> -SW -- <path>, commit, with <c> before
  // the paths: a new path goes, and a path of the start commit comes back as it was.
  sh(dir, 'reset', '--soft', start);
  answered(call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs]));
  sh(dir, 'restore', '-s', start, '-SW', '--', 'hooks/x.js', 'src/b.js', 'qory.yaml');
  assert.ok(!fs.existsSync(path.join(dir, 'hooks/x.js')) && !fs.existsSync(path.join(dir, 'src/b.js')));
  assert.equal(fs.readFileSync(path.join(dir, 'qory.yaml'), 'utf8'), before);
  sh(dir, ...IDENT, 'commit', '-q', '-m', 'again');
  const green = call(dir, ['scope', 'deliverable:d-1', '--inputs', inputs]);
  assert.equal(green.status, 0, green.out);
  assert.equal(green.lines[0], 'Passed: 1 changed path in the files of d-1, 1 commit with no key.');
  assert.equal(call(dir, ['freeze', 'deliverable:d-1', '--inputs', inputs]).status, 0);
});

test('scope and freeze with --inputs: the order of the rows of the build plan counts, not the ids', () => {
  const rows = (plan) => plan.split('\n');
  const swapped = rows(PLAN()).map((line) => line)
    .map((line, at, all) => (line.startsWith('| d-1 ') ? all[at + 1] : line.startsWith('| d-2 ') ? all[at - 1] : line))
    .join('\n');
  assert.ok(swapped.indexOf('| d-2 ') < swapped.indexOf('| d-1 '));
  for (const verb of ['scope', 'freeze']) {
    // d-1 is the second row: a committed file of d-2, the first row, is accepted.
    const dir = checkout(swapped);
    const start = sh(dir, 'rev-parse', 'HEAD');
    const inputs = started(dir, start);
    commitFiles(dir, 'settings', { 'qory.yaml': 'harness: {modules: []}\n' });
    write(dir, 'src/a.js', 'exports.add = (a, b) => b + a;\n');
    const second = call(dir, [verb, 'deliverable:d-1', '--inputs', inputs]);
    assert.equal(second.status, 0, `${verb} d-1: ${second.out}`);
    // d-2 is the first row: a committed file of d-1, the second row, is refused.
    const other = checkout(swapped);
    const base = sh(other, 'rev-parse', 'HEAD');
    const otherInputs = started(other, base);
    commitFiles(other, 'step', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
    write(other, 'qory.yaml', 'harness: {modules: [x]}\n');
    const first = call(other, [verb, 'deliverable:d-2', '--inputs', otherInputs]);
    assert.equal(first.status, 0, `${verb} d-2: ${first.out}`);
    assert.equal(first.lines[0], 'Take "src/a.js" out of the commits since the base: it is outside the files of d-2.');
  }
});

test('scope and freeze print no line over 100 characters for a long argument, path, id or label', () => {
  const dir = checkout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const inputs = started(dir, start);
  const artifacts = snapshot(dir);
  const long = path.join(tmp, 'b'.repeat(40), 'c'.repeat(40));
  fs.mkdirSync(path.dirname(long), { recursive: true });
  fs.cpSync(artifacts, long, { recursive: true });
  const missing = path.join(tmp, 'm'.repeat(80), 'inputs.json');
  const calls = [
    ['scope', 'deliverable:d-1', 'x'.repeat(90)], ['freeze', 'deliverable:d-1', 'foo'], ['scope', 'fix:f1', '--inputs', missing],
    ['freeze', 'fix:f1', '--inputs', inputs, '--artifacts', long],
    ['scope', `deliverable:d-${'9'.repeat(90)}`, '--inputs', inputs],
    ['freeze', `deliverable:d-${'9'.repeat(90)}`, '--inputs', inputs],
    ['freeze', 'deliverable:d-1', '--inputs', inputs, '--base', start],
  ];
  const outputs = calls.map((argv) => {
    const got = call(dir, argv);
    return { argv, got: { ...got, lines: `${got.out}${got.err}`.split('\n').filter(Boolean) } };
  });
  // A wrong argument exits 2 and the checks script adds its own usage text, which has no
  // limit here: only the lines of the verb count.
  const ours = (got) => got.lines.filter((line) => /^(Give |"x+|"foo")/.test(line) ||
    /is none of them, nor --base, --inputs, --artifacts(?: or --folder|, --folder or --clone)\.$/.test(line));
  assert.deepEqual(outputs.slice(0, 2).map(({ got }) => ours(got).length), [2, 2]);
  for (const { argv, got } of outputs) {
    assert.ok(got.lines.length > 0, argv.join(' '));
    for (const line of argv[2] === 'x'.repeat(90) || argv[2] === 'foo' ? ours(got) : got.lines) assert.ok(line.length <= 100, `${argv.join(' ').slice(0, 40)}: ${line.length}: ${line}`);
  }
  assert.match(outputs[3].got.lines[1], /^  --artifacts is not the folder of qory\.start_artifacts, "\.\.\./);
  assert.match(outputs[5].got.lines[0], /^Give freeze a deliverable of the build plan: version 1 has no d-9{25}\.\.\.\.$/);
  assert.match(outputs[6].got.lines.at(-1), /^Froze no new commit for deliverable:d-1: no change; 0 commits since [0-9a-f]{12} passed\.$/);
  // freeze with a label of 22 characters and 500 commits is the longest of that line.
  const label = `deliverable:d-${'9'.repeat(30)}`;
  assert.ok(`Froze no new commit for ${label.slice(0, 19)}...: no change; 500 commits since ${'a'.repeat(12)} passed.`.length <= 100);
});

// ---- report-build ----------------------------------------------------------------------

const TEXT = ['# Add the sum helper', '', '## Problem', '', 'Adding two numbers needs a helper.', '',
  '## Change', '', 'The helper is in src/b.js.', '', '## Tests', '', 'One test covers it.', ''].join('\n');
const T0 = '2026-11-15T10:00:00Z';
// The two agent starts of the row fix:f1 of buildRepo.
const ATTEMPTS = [
  { agent: 'software-developer', role: 'developer', tier: 'thinking', model: 'model-a' },
  { agent: 'software-debugger', role: 'debugger', tier: 'balanced', model: 'unknown' },
];

// buildRepo returns a locked checkout whose ledger has a change and two fixes, each done
// with one commit, and a submission text. start is the head when the run started, and
// commits the three commits of the rows.
function buildRepo(report) {
  const dir = lockedCheckout();
  const start = sh(dir, 'rev-parse', 'HEAD');
  const commits = ['change', 'fix 1', 'fix 2'].map((message, at) =>
    commitFiles(dir, message, { [`src/part${at}.js`]: `exports.n = ${at};\n` }));
  const row = (id, kind, base, commit, extra = {}) => ({
    id, pass: 1, kind, workflow: 'implement-plan', inputs: 'a'.repeat(64), state: 'done', base,
    commit, attempts: [], replays: 0, started_at: T0, ended_at: T0, ...extra,
  });
  const ledger = { steps: [
    row('deliverable:d-1', 'deliverable', start, commits[0], report ? { report } : {}),
    row('fix:f1', 'fix', commits[0], commits[1], { attempts: ATTEMPTS }),
    row('fix:f2', 'fix', commits[1], commits[2]),
  ], escalations: [] };
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  write(dir, '.qory/artifacts/.reports/submission.md', TEXT);
  return { dir, start, commits, ledger };
}

// The outbox folder is .qory/outbox/ of the checkout. qory gives the verb its absolute path in
// qory.outbox of the inputs file. bcall adds --inputs .qory/in/inputs.json when argv has none,
// and sets qory.outbox in the file of --inputs; options.outbox replaces it, undefined drops it.
// It also adds the start members, with start_artifacts beside the file, as qory writes them.
const outboxFolder = (dir) => path.join(dir, '.qory/outbox');
const outboxPath = (dir) => path.join(outboxFolder(dir), 'pull-request/pull-request.json');
function bcall(dir, argv, options = {}) {
  const args = argv.includes('--inputs') ? argv
    : [...argv, '--inputs', path.join(dir, '.qory/in/inputs.json')];
  const file = path.resolve(dir, args[args.indexOf('--inputs') + 1] || '');
  let data = {};
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    // A missing file starts empty.
  }
  const qory = { outbox: outboxFolder(dir), start_commits: [],
    start_artifacts: path.join(path.dirname(file), 'start-artifacts'), ...data.qory };
  if (Object.hasOwn(options, 'outbox')) qory.outbox = options.outbox;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ...data, qory }));
  return call(dir, args, options);
}
const outboxOf = (dir) => JSON.parse(fs.readFileSync(outboxPath(dir), 'utf8'));
const reportOf = (dir) => fs.readFileSync(path.join(dir, '.qory/artifacts/build-report.md'), 'utf8');

test('report-build: runs from a copy of the skill in the plugin folder of a home', () => {
  const { dir } = buildRepo();
  const home = path.join(tmp, `copies-${++homes}`);
  const core = composed.compose(home);
  const skills = path.join(home, 'claude', 'plugin', 'skills');
  fs.cpSync(path.join(core, 'skills'), skills, { recursive: true });
  fs.cpSync(SKILL, path.join(skills, path.basename(SKILL)), { recursive: true });
  const got = bcall(dir, ['report-build'], { plugin: path.dirname(skills) });
  assert.equal(got.status, 0, got.out + got.err);
  assert.ok(fs.existsSync(outboxPath(dir)));
});

test('report-build --variables: writes points.json with the one point, and removes the output ' +
  'file', () => {
  const { dir } = buildRepo();
  const points = path.join(dir, '.qory/artifacts/points.json');
  for (const [argv, text] of [
    [['--fast', '--variables', 'SITE_URL'], 'SITE_URL is not set.'],
    [['--variables', 'A_1,B'], 'A_1 and B are not set.'],
    [['--fast', '--variables', 'A,B,C'], 'A, B and C are not set.']]) {
    assert.equal(bcall(dir, ['report-build']).status, 0);
    assert.ok(fs.existsSync(outboxPath(dir)));
    const got = bcall(dir, ['report-build', ...argv]);
    assert.equal(got.status, 0, got.out + got.err);
    assert.equal(got.lines.at(-1), `Wrote points.json: ${text}`);
    assert.deepEqual(JSON.parse(fs.readFileSync(points, 'utf8')), [{ text,
      action: 'run_again', variables: argv.at(-1).split(',') }]);
    assert.equal(fs.existsSync(outboxPath(dir)), false);
    const checked = call(dir, ['check', 'points', points]);
    assert.equal(checked.status, 0, checked.out + checked.err);
  }
  // check points has a finding for the point of a wrong name or of no name, so that the end
  // check refuses it.
  for (const [argv, first] of [[['--variables', 'SITE-URL'], 'Set each variable of point 1 ' +
    'to a name of at most 128 letters, digits and _, not first a digit.'],
  [['--variables', ''], 'Set the variables of point 1 to a list of 1 to 32 names.'],
  [['--fast', '--inputs', path.join(dir, '.qory/in/inputs.json'), '--variables'],
    'Set the variables of point 1 to a list of 1 to 32 names.']]) {
    const got = bcall(dir, ['report-build', ...argv]);
    assert.equal(got.status, 0, got.out + got.err);
    assert.equal(fs.existsSync(outboxPath(dir)), false);
    const checked = call(dir, ['check', 'points', points]);
    assert.equal(checked.lines[0], first, argv.join(' '));
    assert.match(checked.out + checked.err, /; 1 finding\.$/m);
  }
});

test('report-build: ## Replies has the reply of each done row of a fix, in the order of the ' +
  'ledger', () => {
  const { dir, ledger } = buildRepo();
  ledger.steps[1].reply = { kind: 'disputed', reason: `The export is empty by design. ${
    'x'.repeat(600)}` };
  ledger.steps[2].reply = { kind: 'fixed', reason: 'The export writes one line per order.' };
  ledger.steps.push({ ...ledger.steps[2], id: 'fix:f4', pass: 1, state: 'failed',
    commit: undefined, reply: { kind: 'fixed', reason: 'Never shown.' } });
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 0, got.out + got.err);
  const replies = reportOf(dir).split('## Replies\n\n')[1].split('\n\n## Checks')[0]
    .split('\n');
  assert.equal(replies.length, 2, replies.join('\n'));
  assert.ok(replies[0].startsWith('- f1, disputed: The export is empty by design. xxx'));
  assert.equal([...replies[0]].length, '- f1, disputed: '.length + 500);
  assert.equal(replies[1], '- f2, fixed: The export writes one line per order.');
  const checked = call(dir, ['check', 'build-report', '--inputs', path.join(dir,
    '.qory/in/inputs.json'), path.join(dir, '.qory/artifacts/build-report.md')]);
  assert.equal(checked.status, 0, checked.out + checked.err);
  // The render takes rows in the order given, any id, and replaces a text that the check of
  // the report rejects.
  const { LIBRARY } = require(path.join(MODULES,
    'core/skills/running-a-workflow/lib/registry.cjs'));
  const lib = { ...LIBRARY, ...require(path.join(SKILL, 'lib/documents.cjs'))(LIBRARY) };
  const { repliesText } = require(path.join(SKILL, 'lib/report-build.cjs'))(lib);
  const machine = lib.machinePattern('/home/dev');
  assert.deepEqual(repliesText([], machine), ['No reply.']);
  const REFUSED = 'a reply that this report cannot show';
  assert.deepEqual(repliesText([{ id: 'p2', words: 'the colour', word: 'fixed', text: 'Blue.' },
    { id: 'f1', word: 'disputed', text: 'See /home/dev/notes.txt.' }], machine),
  ['- p2, "the colour", fixed: Blue.', `- f1, disputed: ${REFUSED}`]);
  // The words of a person with a link or a path of the machine are "…", and the reply stays;
  // a reply that the report refuses too is replaced.
  assert.deepEqual(repliesText([
    { id: 'p3', words: 'The page http://localhost:3000/export has no header row',
      word: 'not built', text: 'Add a header row.' },
    { id: 'p4', words: 'The file /home/dev/export.csv has no header row', word: 'fixed',
      text: 'The export starts with a header row.' },
    { id: 'p5', words: 'The file /home/dev/export.csv has no header row', word: 'fixed',
      text: 'See /home/dev/export.csv.' }], machine),
  ['- p3, "\u2026", not built: Add a header row.',
    '- p4, "\u2026", fixed: The export starts with a header row.',
    `- p5, "\u2026", fixed: ${REFUSED}`]);
});

// storeVersion writes text as version 1 of type in the artifact folder of dir and lists it in
// index.json, with the decision when given.
function storeVersion(dir, type, file, text, decision) {
  write(dir, `.qory/artifacts/${type}/main/v1/${file}`, text);
  const index = JSON.parse(fs.readFileSync(path.join(dir, '.qory/artifacts/index.json'), 'utf8'));
  index.artifacts = index.artifacts.filter((one) => one.type !== type);
  index.artifacts.push({ type, name: 'main', approved_version: null, newest_version: 1,
    versions: [{ id: `${type}_1`, number: 1, writer: { kind: 'run', run_id: 'run_1' }, files: [],
      ...(decision ? { decision } : {}) }] });
  write(dir, '.qory/artifacts/index.json', JSON.stringify(index));
}

test('report-build: ## Replies has a row for each point of feedback after the findings', () => {
  const { dir, ledger } = buildRepo();
  ledger.steps[2].reply = { kind: 'fixed', reason: 'The export writes one line per order.' };
  // The done row of p1 has a reply, which only the point's row shows.
  ledger.steps.push({ ...ledger.steps[2], id: 'fix:p1', pass: 1,
    reply: { kind: 'fixed', reason: 'The export starts with a header row.' } });
  // The point p8 was fixed in pass 1, and its pass 2 failed: the highest pass counts.
  ledger.steps.push({ ...ledger.steps[2], id: 'fix:p8', pass: 1,
    reply: { kind: 'fixed', reason: 'The old fix of p8.' } },
  { ...ledger.steps[2], id: 'fix:p8', pass: 2, state: 'failed', commit: undefined,
    reply: undefined });
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  const point = (id, sort, quote, more) => ({ id, source: 'gd_1', quote, sort,
    change: `The change of ${id}.`, reply: `The reply to ${id}.`, ...more });
  storeVersion(dir, 'feedback', 'feedback.json', JSON.stringify({
    sources: [{ kind: 'note', id: 'gd_1', at: T0, text: 'Notes.' }],
    points: [point('p1', 'fix', 'Add a header row to the export.'),
      point('p2', 'fix', 'Sort the export by date.', { reply: undefined }),
      point('p3', 'criterion-change', 'Raise the row limit of AC-2 from 50 to 100.',
        { output: 'acceptance-criteria', item: 'ac-2' }),
      point('p4', 'criterion-change', 'The total "must" show **cents**.',
        { output: 'demo-scenarios' }),
      point('p5', 'question', 'Which currency?', { question: 'q1' }),
      point('p6', 'question', 'Which date?', { question: 'q2' }),
      // A link in the words of a person, which the check of feedback takes.
      point('p7', 'fix', 'The page http://localhost:3000/export has no header row.'),
      point('p8', 'fix', 'Show the total.')] }));
  storeVersion(dir, 'acceptance-criteria', 'acceptance-criteria.json', '{}', 'gd_1');
  storeVersion(dir, 'questions', 'questions.json', JSON.stringify({ questions: [
    { id: 'q1', state: 'answered' }, { id: 'q2', state: 'open' }] }));
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 0, got.out + got.err);
  const replies = reportOf(dir).split('## Replies\n\n')[1].split('\n\n## Checks')[0]
    .split('\n');
  // A fix with no done row is not built, with the reply of the point, else its change. The
  // words of a point have an ellipsis for an item id, and single quotes for double quotes.
  assert.deepEqual(replies, [
    '- f2, fixed: The export writes one line per order.',
    '- p1, "Add a header row to the export", fixed: The export starts with a header row.',
    '- p2, "Sort the export by date", not built: The change of p2.',
    '- p3, "Raise the row limit of … from 50 to 100", criterion changed: The reply to p3.',
    '- p4, "The total \'must\' show cents", not changed: The reply to p4.',
    '- p5, "Which currency", answered: The reply to p5.',
    '- p6, "Which date", not answered: The reply to p6.',
    '- p7, "\u2026", not built: The reply to p7.',
    '- p8, "Show the total", not built: The reply to p8.',
  ]);
  const checked = call(dir, ['check', 'build-report', '--inputs', path.join(dir,
    '.qory/in/inputs.json'), path.join(dir, '.qory/artifacts/build-report.md')]);
  assert.equal(checked.status, 0, checked.out + checked.err);
});

// A point fixed on the fast track, then a switch to Standard: the revert of the switch takes the
// fix back, so the Standard build report lists the point as not built, and feedback points
// lists it again for implement-plan. A point fixed on Standard after the revert stays fixed
// when the work item goes back to the fast track, which reverts nothing, and the items Left out
// and the replies to findings of a row before the revert are gone from the report. A point
// outside the fast track has no row on Standard, whose Shape and criteria take the request.
test('report-build and feedback points: a done revert after a fix opens its point again', () => {
  const { dir, start, ledger } = buildRepo();
  const fast = (id, kind, extra) => ({ ...ledger.steps[0], id, kind,
    workflow: 'implement-fast-track', base: start, commit: start, ...extra });
  ledger.steps.unshift(fast('small-change', 'small-change'),
    fast('fix:p1', 'fix', { reply: { kind: 'fixed', reason: 'The button reads "Okay".' },
      report: 'Changed the label.\n\nLeft out:\n- Tooltip: the fast track keeps it.\n\ndone\n' }),
    fast('fix:f9', 'fix', { reply: { kind: 'fixed', reason: 'The old fix of f9.' } }),
    fast('revert', 'revert', { workflow: 'plan-implementation' }));
  ledger.steps.push({ ...ledger.steps[4], id: 'fix:p2', kind: 'fix',
    reply: { kind: 'fixed', reason: 'The total shows cents.' } });
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  storeVersion(dir, 'build-ledger', 'build-ledger.json', JSON.stringify(ledger));
  storeVersion(dir, 'feedback', 'feedback.json', JSON.stringify({
    sources: [{ kind: 'note', id: 'gd_1', at: T0, text: 'Write "Okay" on the button.' }],
    points: [{ id: 'p1', source: 'gd_1', quote: 'Write "Okay" on the button.', sort: 'fix',
      change: 'The button reads "Okay".' }, { id: 'p2', source: 'gd_1',
      quote: 'Show cents in the total.', sort: 'fix', change: 'The total shows cents.' },
    { id: 'p3', source: 'gd_1', quote: 'Send each order twice.', sort: 'outside',
      change: 'Send each order twice.' }] }));
  const points = call(dir, ['feedback', 'points']);
  assert.equal(points.status, 0, points.out + points.err);
  assert.deepEqual(points.lines, ['Fix first: p1: The button reads "Okay".',
    'Words of p1: Write \'Okay\' on the button',
    'Open points: 1 to fix; 0 groups of criterion changes.']);
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.ok(reportOf(dir).includes('\n- p1, "Write \'Okay\' on the button", not built: The ' +
    'button reads "Okay".\n'), reportOf(dir));
  assert.ok(reportOf(dir).includes('\n- p2, "Show cents in the total", fixed: The total shows ' +
    'cents.\n'), reportOf(dir));
  assert.ok(!reportOf(dir).includes('Tooltip'), reportOf(dir));
  // Only the reply of f9, before the revert, is gone, and the point outside has no row.
  const replies = reportOf(dir).split('## Replies\n\n')[1].split('\n\n## Checks')[0];
  assert.deepEqual(replies.split('\n').map((line) => line.split(',')[0]),
    ['- p1', '- p2'], replies);
  const checked = call(dir, ['check', 'build-report', '--inputs', path.join(dir,
    '.qory/in/inputs.json'), path.join(dir, '.qory/artifacts/build-report.md')]);
  assert.equal(checked.status, 0, checked.out + checked.err);
  // A fix of the point after the revert closes it again.
  ledger.steps.push({ ...ledger.steps[4], id: 'fix:p1', pass: 2, kind: 'fix', report: undefined,
    reply: { kind: 'fixed', reason: 'The button reads "Okay" again.' } });
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  storeVersion(dir, 'build-ledger', 'build-ledger.json', JSON.stringify(ledger));
  assert.deepEqual(call(dir, ['feedback', 'points']).lines,
    ['Open points: 0 to fix; 0 groups of criterion changes.']);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(reportOf(dir).includes('\n- p1, "Write \'Okay\' on the button", fixed: The ' +
    'button reads "Okay" again.\n'), reportOf(dir));
});

// A done revert that made a commit while the head is still at its base: qory did not push that
// commit, as revert-attempt reads it, so the revert takes nothing back. Once the head has moved
// on from the base, the revert counts.
test('report-build and feedback points: a revert that qory did not push takes nothing back', () => {
  const { dir, commits, ledger } = buildRepo();
  ledger.steps.push({ ...ledger.steps[2], id: 'fix:p1', base: commits[2], commit: commits[2],
    reply: { kind: 'fixed', reason: 'The button reads "Okay".' } },
  { ...ledger.steps[2], id: 'revert', kind: 'revert', workflow: 'plan-implementation',
    base: commits[2], commit: commits[0] });
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  storeVersion(dir, 'build-ledger', 'build-ledger.json', JSON.stringify(ledger));
  storeVersion(dir, 'feedback', 'feedback.json', JSON.stringify({
    sources: [{ kind: 'note', id: 'gd_1', at: T0, text: 'Write "Okay" on the button.' }],
    points: [{ id: 'p1', source: 'gd_1', quote: 'Write "Okay" on the button.', sort: 'fix',
      change: 'The button reads "Okay".' }] }));
  const p1 = (word) => `\n- p1, "Write 'Okay' on the button", ${word}: The button reads ` +
    '"Okay".\n';
  assert.deepEqual(call(dir, ['feedback', 'points']).lines,
    ['Open points: 0 to fix; 0 groups of criterion changes.']);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(reportOf(dir).includes(p1('fixed')), reportOf(dir));
  commitFiles(dir, 'after', { 'src/after.js': 'exports.n = 9;\n' });
  assert.deepEqual(call(dir, ['feedback', 'points']).lines, ['Fix first: p1: The button reads ' +
    '"Okay".', 'Words of p1: Write \'Okay\' on the button',
  'Open points: 1 to fix; 0 groups of criterion changes.']);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(reportOf(dir).includes(p1('not built')), reportOf(dir));
});

test('report-build: a change and two fixes write an output that lists the three commits', () => {
  const left = 'Built it.\n\nLeft out:\n- Export of dates: nobody reads them yet.\n- Retry: the call never fails.\n\n## Next\n\nDone.';
  const { dir, commits } = buildRepo(left);
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(got.lines.at(-1),
    'Wrote build-report.md and <outbox>/pull-request/pull-request.json.');
  const raw = fs.readFileSync(outboxPath(dir), 'utf8');
  assert.ok(raw.endsWith('}\n') && raw.split('\n').length === 2, raw);
  const output = JSON.parse(raw);
  assert.deepEqual(Object.keys(output), ['title', 'text', 'steps']);
  assert.equal(output.title, 'Add the sum helper');
  assert.equal(output.text, TEXT.split('\n').slice(2).join('\n').trim());
  assert.deepEqual(output.steps, [{ commit: commits[0], step: 'deliverable:d-1' },
    { commit: commits[1], step: 'fix:f1' }, { commit: commits[2], step: 'fix:f2' }]);
  const text = reportOf(dir);
  assert.ok(text.endsWith('\n') && !text.endsWith('\n\n'));
  assert.ok(text.startsWith('## Summary\n\n**3 of 3 steps** done. **0 of 2 acceptance checks** ' +
    'green.\n\n## Steps\n\n'), text);
  // Role, Tier and Model list each agent start of a row in order, and none for a row with none.
  const steps = (ids) => ids.map(([id, at, cells]) =>
    `| ${id} | 1 | ${id.split(':')[0]} | done | ${commits[at]} | ${cells} |`).join('\n');
  assert.ok(text.includes(['| Step | Pass | Kind | State | Commit | Role | Tier | Model |',
    '|---|---|---|---|---|---|---|---|', steps([['deliverable:d-1', 0, 'none | none | none'],
      ['fix:f1', 1, 'developer, debugger | thinking, balanced | model-a, unknown'],
      ['fix:f2', 2, 'none | none | none']])].join('\n')), text);
  // Counts has the replays, the rounds and the returns, and no other point.
  assert.ok(text.includes(['## Review rounds', '', 'No review round.', '',
    'The result of the last round is in the review in Qory Apiary, not in this report.', '',
    '## Replies', '', 'No reply.', '', '## Checks', '', '| Check | Start | Head |',
    '|---|---|---|', '| ac-1: tests/ac1.test.js | red | unknown |',
    '| ac-2: tests/ac2.test.js | red | unknown |', '',
    '## Counts', '', '- **Replayed steps**: 0', '- **Review rounds**: 0', '- **Returns**: 0', '',
    ''].join('\n')), text);
  // With no list of the submission writer, the report has the list of each step.
  assert.doesNotMatch(text, /Full suite|## Not |Every step/);
  assert.ok(text.endsWith('## Left out when each step ended\n\n- deliverable:d-1: Export of dates: nobody reads them yet.\n- deliverable:d-1: Retry: the call never fails.\n'));
  // The same records give the same bytes.
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.equal(reportOf(dir), text);
  // A stored lock that the schema of its type refuses counts as no lock: the report lists no
  // check of it.
  const lockFile = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  const valid = fs.readFileSync(lockFile, 'utf8');
  fs.writeFileSync(lockFile, JSON.stringify({ ...JSON.parse(valid), earlier: [] }));
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(!reportOf(dir).includes('| ac-1: tests/ac1.test.js |'), reportOf(dir));
  fs.writeFileSync(lockFile, valid);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.equal(reportOf(dir), text);
  assert.equal(fs.readFileSync(outboxPath(dir), 'utf8'), raw);
});

test('report-build: the text of a change of a sensitive area is the text of the writer', () => {
  const { dir, start } = buildRepo();
  commitFiles(dir, 'dependencies', { 'package.json': '{}\n' });
  const home = path.join(tmp, `areas-${++homes}`);
  composed.runHome(home, { harness_extensions: {}, branch_base: { commit: start,
    tree: sh(dir, 'rev-parse', `${start}^{tree}`) } });
  const got = bcall(dir, ['report-build'], { env: { QORY_HARNESS_HOME: home } });
  assert.equal(got.status, 0, got.out + got.err);
  // Catches: a part of the sensitive areas before or after the text.
  assert.equal(outboxOf(dir).text, TEXT.split('\n').slice(2).join('\n').trim());
});

// Catches: a member reads parts that a later step built, or that nothing is left out although
// nobody checked the parts.
test('report-build: with the list of the submission writer, the report has only the parts still not built', () => {
  const { dir } = buildRepo('Built it.\n\nLeft out:\n- Footer: d-2 builds it.\n- Retry: see /Users/jo/app.js.\n');
  const file = path.join(dir, '.qory/artifacts/.reports/left-out.md');
  const report = path.join(dir, '.qory/artifacts/build-report.md');
  const list = (text) => {
    fs.writeFileSync(file, text);
    assert.equal(bcall(dir, ['report-build']).status, 0);
    const checked = call(dir, ['check', 'build-report', report]);
    assert.equal(checked.status, 0, checked.out);
    return reportOf(dir).split('\n## Left out')[1];
  };
  const of = (one, two) => `- deliverable:d-1, pass 1, item 1: ${one}\n` +
    `- deliverable:d-1, pass 1, item 2: ${two}\n`;
  const words = 'A failed payment is not tried again, so the buyer must pay again.';
  assert.equal(list(of('built', words)), `\n\n- ${words}\n`);
  assert.equal(list(of(words, 'built')), `\n\n- ${words}\n`);
  assert.equal(list(of('built', 'built')), undefined);
  // A list that lacks a part, has another one, one twice, more text or a refused line does not
  // count, and the report has the parts of the steps, with "…" for a word that it cannot show.
  const ended = ' when each step ended\n\n- deliverable:d-1: Footer: d-2 builds it.\n' +
    '- deliverable:d-1: Retry: see …\n';
  for (const text of ['', of('built', 'built').split('\n')[0], `${of('built', 'built')}Done.\n`,
    of('built', 'built').replace('item 2', 'item 3'), of('built', 'built').replace('item 2', 'item 1'),
    of('built', 'built').replace('pass 1, item 2', 'pass 2, item 2'), of('built', 'See /Users/jo/app.js.')]) {
    assert.equal(list(text), ended, text);
  }
  // left-out prints each part of the ledger, also those taken as built, and removes the list of
  // an earlier start of the writer.
  fs.writeFileSync(file, of('built', 'built'));
  const got = call(dir, ['left-out']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual(got.lines, ['Left out by the steps:',
    '- deliverable:d-1, pass 1, item 1: Footer: d-2 builds it.',
    '- deliverable:d-1, pass 1, item 2: Retry: see /Users/jo/app.js.']);
  assert.ok(!fs.existsSync(file));
  // A list that the report cannot read is one part for the writer and the reviewer.
  setReport(dir, 'Built it.\n\nLeft out:\n  - Footer: it stays.\n');
  assert.deepEqual(call(dir, ['left-out']).lines, ['Left out by the steps:',
    '- deliverable:d-1, pass 1, item 1: Left out: - Footer: it stays.']);
  for (const word of ['built', 'Built.', 'BUILT']) {
    assert.equal(list(`- deliverable:d-1, pass 1, item 1: ${word}\n`), undefined, word);
  }
  // It starts at its header, not at the words in a sentence before it, and nothing of it is cut.
  const long = 'the buyer sees no total '.repeat(30).trim();
  setReport(dir, `Nothing else was left out: see below.\n\nLeft out:\n- Footer: ${long}\n  at the end.\nMore.\n`);
  assert.deepEqual(call(dir, ['left-out']).lines, ['Left out by the steps:',
    `- deliverable:d-1, pass 1, item 1: Left out: - Footer: ${long} at the end. More.`]);
  // An item that can be read is whole for them too; only the report cuts it.
  setReport(dir, `Nothing else was left out: see below.\n\nLeft out:\n- Footer: ${long}\n  at the end.\n- Retry: it stays.\n`);
  assert.deepEqual(call(dir, ['left-out']).lines, ['Left out by the steps:',
    `- deliverable:d-1, pass 1, item 1: Footer: ${long} at the end.`,
    '- deliverable:d-1, pass 1, item 2: Retry: it stays.']);
  setReport(dir, 'Built it.\n\nLeft out: none\n');
  assert.deepEqual(call(dir, ['left-out']).lines, ['Left out by the steps: none.']);
  assert.equal(call(dir, ['left-out', 'x']).status, 2);
});

test('report-build: no section Left out when no row has an item', () => {
  const { dir } = buildRepo('Built it.\n\nLeft out: none\n');
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.doesNotMatch(reportOf(dir), /Left out/);
});

test('report-build: a commit outside base..HEAD gets no entry, a commit in two ranges goes to the later row, and a commit in no done range gets none', () => {
  const { dir, start, commits, ledger } = buildRepo();
  const before = sh(dir, 'rev-parse', `${start}~1`);
  const extra = commitFiles(dir, 'after', { 'src/after.js': 'exports.n = 9;\n' });
  const row = { ...ledger.steps[1], id: 'fix:f3', base: before, commit: commits[2] };
  // The failed row has a real commit, so that only its state keeps the commit out of steps.
  const failed = { ...ledger.steps[1], id: 'fix:f4', state: 'failed', base: commits[2], commit: extra,
    ended_at: undefined };
  write(dir, '.qory/artifacts/.reports/build-ledger.json',
    JSON.stringify({ steps: [...ledger.steps, row, failed], escalations: [] }));
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 0, got.out + got.err);
  const { steps } = outboxOf(dir);
  // start is before the first base..HEAD range, and the commit after the rows is in none.
  assert.deepEqual(steps, commits.map((commit) => ({ commit, step: 'fix:f3' })));
  assert.equal(steps.some((one) => one.commit === start || one.commit === extra), false);
  assert.match(reportOf(dir), /\| fix:f4 \| 1 \| fix \| failed \| [0-9a-f]{40} \|/);
  assert.match(reportOf(dir), /## Not finished\n\n- fix:f4: failed\n/);
  // A done row of a fix from a member's feedback, which has no reply, is a step of the report.
  write(dir, '.qory/artifacts/.reports/build-ledger.json',
    JSON.stringify({ steps: [...ledger.steps, { ...row, id: 'fix:p1' }], escalations: [] }));
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.deepEqual(outboxOf(dir).steps, commits.map((commit) => ({ commit, step: 'fix:p1' })));
  assert.match(reportOf(dir), /\| fix:p1 \| 1 \| fix \| done \| [0-9a-f]{40} \|/);
  // The commits of a cancelled run are on no branch: such a row has no entry, and a first
  // row with such a base leaves no step.
  const lost = { ...ledger.steps[1], id: 'fix:f5', base: 'c'.repeat(40), commit: 'b'.repeat(40) };
  write(dir, '.qory/artifacts/.reports/build-ledger.json',
    JSON.stringify({ steps: [...ledger.steps, lost], escalations: [] }));
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.deepEqual(outboxOf(dir).steps.map((one) => one.step),
    ['deliverable:d-1', 'fix:f1', 'fix:f2']);
  write(dir, '.qory/artifacts/.reports/build-ledger.json',
    JSON.stringify({ steps: [{ ...lost, id: 'plan', kind: 'plan' }, ...ledger.steps], escalations: [] }));
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.deepEqual(outboxOf(dir).steps, []);
});

test('report-build: with only qory.outbox in the inputs file, the verb writes the output', () => {
  const { dir } = buildRepo();
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual(got.lines,
    ['Wrote build-report.md and <outbox>/pull-request/pull-request.json.']);
  assert.deepEqual(Object.keys(outboxOf(dir)), ['title', 'text', 'steps']);
  assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/build-report.md')), true);
});

// The destination decides whether the change opens as a draft, whatever the stage's reviewers.
test('report-build: no draft member, for a stage with reviewers and for one with none', () => {
  const { dir } = buildRepo();
  const membersWith = (qory) => {
    count += 1;
    const inputs = path.join(tmp, `in-${count}`, 'inputs.json');
    write(path.dirname(inputs), 'inputs.json', JSON.stringify({ qory }));
    const got = bcall(dir, ['report-build', '--inputs', inputs]);
    assert.equal(got.status, 0, got.out + got.err);
    return Object.keys(outboxOf(dir));
  };
  for (const qory of [{}, { stage: {} }, { stage: { reviewers: false } },
    { stage: { reviewers: true } }, { stage: { reviewers: 'code-reviewers' } }]) {
    assert.deepEqual(membersWith(qory), ['title', 'text', 'steps'], JSON.stringify(qory));
  }
});

test('report-build: a bad or missing text writes no file and removes the output', () => {
  const { dir } = buildRepo();
  const file = outboxPath(dir);
  const text = path.join(dir, '.qory/artifacts/.reports/submission.md');
  const refused = (body, first) => {
    // A valid text writes the output file; the text that breaks a rule must remove it.
    fs.writeFileSync(text, TEXT);
    assert.equal(bcall(dir, ['report-build']).status, 0);
    assert.equal(fs.existsSync(file), true);
    fs.rmSync(path.join(dir, '.qory/artifacts/build-report.md'));
    if (body === null) fs.rmSync(text); else fs.writeFileSync(text, body);
    const got = bcall(dir, ['report-build']);
    assert.equal(got.status, 0, got.out + got.err);
    assert.match(got.lines[0], first);
    assert.equal(fs.existsSync(file), false);
    assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/build-report.md')), false);
    assert.match(got.lines.at(-1), /^Wrote no file: \d+ findings? on submission\.md\.$/);
  };
  refused(TEXT.replace('Add the sum', 'Add\tthe sum'),
    /^Remove U\+0009 from the title of submission\.md\.$/);
  // A title that is blank but for joiners has no character to remove: the pattern refuses it.
  refused(TEXT.replace(/^# .*/, '# \u200D \u200C'),
    /^Write the title of submission\.md so that it matches its pattern\.$/);
  refused(TEXT.replace('One test covers it.', `Key ghp_${'A1b2C3d4E5'.repeat(4)}.`),
    /^Remove a key of the shape github-personal-access-token from the text of submission\.md\.$/);
  refused(TEXT.replace('# Add', 'Add'), /^Start submission\.md with the line # <title>\./);
  refused(`${TEXT}<!-- qory:start -->\n`,
    /^Write the text of submission\.md in another form\.$/);
  refused(`${TEXT}${'x'.repeat(20000)}\n`,
    /^Cut the text of submission\.md to at most 20000 characters\.$/);
  refused(null, /^Run the agent submission-writer to write \.reports\/submission\.md\./);
});

test('report-build: a failure of any exit status removes the output', () => {
  const { dir } = buildRepo();
  const file = outboxPath(dir);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.equal(bcall(dir, ['report-build', '--bad']).status, 2);
  assert.equal(fs.existsSync(file), false);
  // Bad arguments beside an --inputs that parses remove it too, in each order of --drop.
  const inputs = path.join(dir, '.qory/in/inputs.json');
  for (const argv of [['--inputs', inputs, '--drop'], ['--drop', '--inputs', inputs, 'x'],
    ['--inputs', inputs, 'x']]) {
    assert.equal(bcall(dir, ['report-build']).status, 0);
    assert.equal(bcall(dir, ['report-build', ...argv]).status, 2, argv.join(' '));
    assert.equal(fs.existsSync(file), false, argv.join(' '));
  }
  assert.equal(bcall(dir, ['report-build']).status, 0);
  fs.rmSync(path.join(dir, '.qory/artifacts/.reports/build-ledger.json'));
  assert.equal(bcall(dir, ['report-build']).status, 3);
  assert.equal(fs.existsSync(file), false);
});

test('report-build: an output path that is a directory exits 3 and leaves no report or ' +
  'temporary file', () => {
  const { dir } = buildRepo();
  const file = outboxPath(dir);
  fs.mkdirSync(file, { recursive: true });
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 3, got.out + got.err);
  assert.match(got.lines[0], /^Make .* a file that you can write, then run report-build again\.$/);
  assert.doesNotMatch(got.err + got.out, /\n\s+at /);
  assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/build-report.md')), false);
  assert.deepEqual(fs.readdirSync(file), []);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['pull-request.json']);
  assert.deepEqual(fs.readdirSync(path.join(dir, '.qory/artifacts')).filter((name) => name.endsWith('.tmp')), []);
});

test('report-build: a title with spaces after it is trimmed', () => {
  const { dir } = buildRepo();
  write(dir, '.qory/artifacts/.reports/submission.md', TEXT.replace('helper\n', 'helper  \t \n'));
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(outboxOf(dir).title, 'Add the sum helper');
});

// fastRepo returns a checkout of a fast-track run: docs/hours.md changes in one commit that
// the ledger row small-change lists, the approved proposal that qory pulled at the start has
// track as its ## Track, and inputs.json lists the start commit, the pulled folder and run, the
// member track that Qory Apiary sets; with null, the file has no such member.
const PROPOSAL = (track) => `# Change the hours\n\n## Summary\n\nChange a text.\n\n## Track\n\n${track}\n`;
function fastRepo({ track = 'Fast track: a document. Change the hours.\n\nReason: It keeps what ' +
  'the product does.', file = 'docs/hours.md', report, run = 'fast-track' } = {}) {
  const dir = checkout();
  commitFiles(dir, 'hours', { 'docs/hours.md': 'Open from 8 to 20.\n' });
  const start = sh(dir, 'rev-parse', 'HEAD');
  const commit = commitFiles(dir, 'change', { [file]: 'Open from 9 to 20.\n' });
  const pulledTo = path.join(tmp, `pulled-${count}`);
  write(pulledTo, 'proposal/main/v1/proposal.md', PROPOSAL(track));
  write(pulledTo, 'index.json', JSON.stringify({ artifacts: [{ type: 'proposal', name: 'main',
    approved_version: 'ver_p1', newest_version: 1, versions: [{ id: 'ver_p1', number: 1,
      writer: { kind: 'person' }, files: [] }] }] }));
  const ledger = { steps: [{ id: 'small-change', pass: 1, kind: 'small-change',
    workflow: 'implement-fast-track', inputs: 'a'.repeat(64), state: 'done', base: start, commit,
    attempts: [], replays: 0, started_at: T0, ended_at: T0, ...(report ? { report } : {}) }],
  escalations: [] };
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  write(dir, '.qory/artifacts/.reports/submission.md', TEXT);
  write(dir, '.qory/in/inputs.json', JSON.stringify({ ...(run === null ? {} : { track: run }),
    qory: { harness_extensions: {}, start_commits: [{ path: dir, commit: start }],
      start_artifacts: pulledTo } }));
  return { dir, start, commit };
}

test('report-build --fast: the report has the opening, the checks, Not run and Left out', () => {
  const { dir, commit } = fastRepo({ report: 'Done.\n\nLeft out:\n- Hours in German: no file has them.\n' });
  const got = bcall(dir, ['report-build', '--fast']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(got.lines.at(-1), 'Wrote build-report.md and <outbox>/pull-request/pull-request.json.');
  assert.equal(reportOf(dir), [
    '# Build report: Fast track', '',
    `The change is a document, made on commit ${commit.slice(0, 12)}.`, '',
    '## Checks that the change is a document', '',
    '| Check | Result |', '|---|---|', '| The change is a document | passed |',
    '| No changed file is in a sensitive area | passed |', '',
    '## Not run', '',
    '- Shape: a member picked the Fast track in Explore, for a document.',
    '- The build plan: the checks of the kind replace it.',
    '',
    '## Left out when each step ended', '', '- small-change: Hours in German: no file has them.', ''].join('\n'));
  // The output file is the one of the standard track, with the row's commit as its step.
  assert.deepEqual(outboxOf(dir).steps, [{ commit, step: 'small-change' }]);
  assert.equal('draft' in outboxOf(dir), false);
  // The report passes the check of its type, in a session with the ledger and without.
  const file = path.join(dir, '.qory/artifacts/build-report.md');
  const checked = call(dir, ['check', 'build-report', '--inputs',
    path.join(dir, '.qory/in/inputs.json'), file]);
  assert.equal(checked.status, 0, checked.out + checked.err);
  // No row with a list gives none.
  const plain = fastRepo();
  assert.equal(bcall(plain.dir, ['report-build', '--fast']).status, 0);
  assert.doesNotMatch(reportOf(plain.dir), /Left out/);
});

test('report-build: the pages with no picture come last on each track, after the parts left out', () => {
  // Catches: a layout that no picture shows and that no person hears of before they accept.
  const some = 'Built it.\n\nLeft out:\n- Footer: nobody sees it.\n';
  const list = ['## Left out when each step ended', '',
    '- deliverable:d-1: Footer: nobody sees it.', ''];
  for (const [repo, left, ...fast] of [[() => buildRepo(some), list],
    [() => buildRepo('Built it.\n\nLeft out: none\n'), []], [fastRepo, [], '--fast']]) {
    const section = (...words) => [...left, '## Changed pages with no picture', '',
      ...words.map((one) => `- ${one}`), ''].join('\n');
    const { dir } = repo();
    const film = (...parts) => ['.qory/artifacts/.film/pages', ...parts].join('/');
    // checked returns what the check of the report prints, which is nothing with no finding.
    const checked = () => {
      const got = call(dir, ['check', 'build-report', '--inputs',
        path.join(dir, '.qory/in/inputs.json'), path.join(dir, '.qory/artifacts/build-report.md')]);
      assert.equal(got.status, 0, got.out + got.err);
      return got.out;
    };
    const built = () => {
      const got = bcall(dir, ['report-build', ...fast]);
      assert.equal(got.status, 0, got.out + got.err);
      assert.equal(checked(), '');
      return reportOf(dir);
    };
    write(dir, film('pages.json'), JSON.stringify({ pages: [
      { path: '/orders', name: 'page-orders' }, { path: '/settings', name: 'page-settings' },
      { path: '/large', name: 'page-large',
        files: ['page-large-360.png', 'page-large-768.png'] },
      // A page in any language, a page with a [, and one that Markdown reads as a link.
      { path: '/заказы[1]', name: 'page-1' }, { path: '/a[b](http://localhost)', name: 'page-a' },
      { path: '/<b>', name: 'page-b' }] }));
    for (const width of [360, 768]) write(dir, film(`page-orders-${width}.png`), 'png');
    assert.ok(built().endsWith(section('/orders at 1280 px', '/settings',
      '/large at 1280 px', '/заказы[1]')), reportOf(dir));
    write(dir, film('page-orders-1280.png'), 'png');
    assert.ok(built().endsWith(section('/settings',
      '/large at 1280 px', '/заказы[1]')), reportOf(dir));
    // The check finds a section that the records no longer give.
    for (const width of [360, 768, 1280]) write(dir, film(`page-settings-${width}.png`), 'png');
    write(dir, film('page-large-1280.png'), 'png');
    for (const name of ['page-1', 'page-a']) {
      for (const width of [360, 768, 1280]) write(dir, film(`${name}-${width}.png`), 'png');
    }
    assert.match(checked(), /The records give the report no section with that heading\./);
    assert.doesNotMatch(built(), /with no picture/);
    assert.equal(/## Left out/.test(reportOf(dir)), left.length > 0);
  }
});

// The feedback of a fast-track run with a point outside the fast track for each [source,
// time], in the artifact folder of dir.
function outsideFeedback(dir, notes) {
  storeVersion(dir, 'feedback', 'feedback.json', JSON.stringify({
    sources: notes.map(([id, at]) => ({ kind: 'note', id, at, text: `Send each order ${id}.` })),
    points: notes.map(([id], at) => ({ id: `p${at + 1}`, source: id, quote: `Send each order ` +
      `${id}`, sort: 'outside', change: `Send each order ${id}.` })) }));
}
const LEFT_OUT = (id) => `- Not built: Send each order ${id}, because the Fast track is only ` +
  'for a document.';

// Back on the fast track after a switch to Standard: the revert of the switch is in the ledger,
// with p1 as the highest id of a point when it began, so only a point outside the fast track
// with a higher id is listed. p1 was sorted on the earlier fast track, and Standard took its
// request. The times of the notes count for nothing.
test('report-build --fast: after a revert, Left out lists only the requests sorted since', () => {
  const { dir, start } = fastRepo();
  const file = path.join(dir, '.qory/artifacts/.reports/build-ledger.json');
  const ledger = JSON.parse(fs.readFileSync(file, 'utf8'));
  ledger.steps.unshift({ ...ledger.steps[0], id: 'revert', kind: 'revert',
    workflow: 'plan-implementation', commit: start, last_point: 'p1' });
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  outsideFeedback(dir, [['gd_old', '2026-11-18T10:00:00Z'], ['gd_new', T0]]);
  assert.equal(bcall(dir, ['report-build', '--fast']).status, 0);
  assert.ok(reportOf(dir).endsWith(`## Left out\n\n${LEFT_OUT('gd_new')}\n`), reportOf(dir));
  // With no revert, both are listed.
  const plain = fastRepo();
  outsideFeedback(plain.dir, [['gd_old', '2026-11-18T10:00:00Z'], ['gd_new', T0]]);
  assert.equal(bcall(plain.dir, ['report-build', '--fast']).status, 0);
  assert.ok(reportOf(plain.dir).endsWith(`## Left out\n\n${LEFT_OUT('gd_old')}\n` +
    `${LEFT_OUT('gd_new')}\n`), reportOf(plain.dir));
});

// Back on the fast track after a switch to Standard, whose triage sorted p1 as a criterion
// change that has not ended: no version has it, so Left out lists it whatever last_point the
// revert of the switch has, and the report passes the check of its type.
test('report-build --fast: a criterion change that has not ended is listed as not built', () => {
  const { dir, start } = fastRepo();
  const file = path.join(dir, '.qory/artifacts/.reports/build-ledger.json');
  const ledger = JSON.parse(fs.readFileSync(file, 'utf8'));
  ledger.steps.unshift({ ...ledger.steps[0], id: 'revert', kind: 'revert',
    workflow: 'plan-implementation', commit: start, last_point: 'p1' });
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  const ask = 'Raise the row limit of AC-2 to 100.';
  storeVersion(dir, 'feedback', 'feedback.json', JSON.stringify({
    sources: [{ kind: 'note', id: 'gd_1', at: T0, text: ask }],
    points: [{ id: 'p1', source: 'gd_1', quote: ask, sort: 'criterion-change',
      output: 'acceptance-criteria', item: 'ac-2', change: 'Raise the row limit to 100.' }] }));
  assert.equal(bcall(dir, ['report-build', '--fast']).status, 0);
  assert.ok(reportOf(dir).endsWith('## Left out\n\n- Not built: Raise the row limit to 100, ' +
    'because the Fast track is only for a document.\n'), reportOf(dir));
  const checked = call(dir, ['check', 'build-report', '--inputs',
    path.join(dir, '.qory/in/inputs.json'), path.join(dir, '.qory/artifacts/build-report.md')]);
  assert.equal(checked.status, 0, checked.out + checked.err);
});

// A criterion change that ended on Standard, before the switch back: a version of the criteria
// that a run wrote has the source of the change as its decision. Standard built it, so Left out
// does not list it. A version with the decision of another note does not end it.
test('report-build --fast: a criterion change that has ended is not listed as not built', () => {
  const { dir } = fastRepo();
  const ask = 'Raise the row limit of AC-2 to 100.';
  storeVersion(dir, 'feedback', 'feedback.json', JSON.stringify({
    sources: [{ kind: 'note', id: 'gd_1', at: T0, text: ask }],
    points: [{ id: 'p1', source: 'gd_1', quote: ask, sort: 'criterion-change',
      output: 'acceptance-criteria', item: 'ac-2', change: 'Raise the row limit to 100.' }] }));
  storeVersion(dir, 'acceptance-criteria', 'acceptance-criteria.json', '{}', 'gd_2');
  assert.equal(bcall(dir, ['report-build', '--fast']).status, 0);
  assert.ok(reportOf(dir).endsWith('## Left out\n\n- Not built: Raise the row limit to 100, ' +
    'because the Fast track is only for a document.\n'), reportOf(dir));
  storeVersion(dir, 'acceptance-criteria', 'acceptance-criteria.json', '{}', 'gd_1');
  assert.equal(bcall(dir, ['report-build', '--fast']).status, 0);
  assert.doesNotMatch(reportOf(dir), /Left out/);
});

// A session that made no commit, such as after a note whose only request is outside the fast
// track, writes build-report.md alone when the report lists a request that the newest version
// lacks: it reads no submission.md, and writes no output file. Once that version is stored,
// the session writes nothing.
test('report-build --fast: with no commit, a new request outside the fast track writes the ' +
  'report alone', () => {
  const { dir, commit } = fastRepo();
  const inputs = path.join(dir, '.qory/in/inputs.json');
  const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  data.qory.start_commits = [{ path: dir, commit }];
  fs.writeFileSync(inputs, JSON.stringify(data));
  fs.rmSync(path.join(dir, '.qory/artifacts/.reports/submission.md'));
  const NO_COMMIT = 'Commit the change of the fast track: the commits since the base change no ' +
    'file.';
  // With no request outside the fast track, nothing.
  const none = bcall(dir, ['report-build', '--fast']);
  assert.equal(none.status, 1, none.out + none.err);
  assert.equal(none.lines[0], NO_COMMIT);
  outsideFeedback(dir, [['gd_1', T0]]);
  const got = bcall(dir, ['report-build', '--fast']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(got.lines.at(-1), 'Wrote build-report.md and no output file: the session made ' +
    'no commit.');
  assert.equal(fs.existsSync(outboxPath(dir)), false);
  const text = reportOf(dir);
  assert.ok(text.startsWith('# Build report: Fast track\n\nThe change is a document, made on ' +
    `commit ${commit.slice(0, 12)}.\n`), text);
  assert.ok(text.endsWith(`## Left out\n\n${LEFT_OUT('gd_1')}\n`), text);
  const report = path.join(dir, '.qory/artifacts/build-report.md');
  const checked = call(dir, ['check', 'build-report', '--inputs', inputs, report]);
  assert.equal(checked.status, 0, checked.out + checked.err);
  storeVersion(dir, 'build-report', 'build-report.md', text);
  fs.rmSync(report);
  const again = bcall(dir, ['report-build', '--fast']);
  assert.equal(again.status, 1, again.out + again.err);
  assert.equal(again.lines[0], NO_COMMIT);
  assert.equal(fs.existsSync(report), false);
});

test('report-build --fast: a change that is not of the kind writes no file', () => {
  const { dir } = fastRepo({ file: 'src/b.js' });
  // A file of code is no document, so the proof of the kind fails.
  const got = bcall(dir, ['report-build', '--fast']);
  assert.equal(got.status, 1, got.out + got.err);
  assert.match(got.lines.at(-1), /^Wrote no file: the proof of the kind has \d+ findings?\.$/);
  assert.equal(fs.existsSync(outboxPath(dir)), false);
  assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/build-report.md')), false);
});

test('report-build --fast: a failed proof removes an earlier output file, and names the fix first', () => {
  const { dir } = fastRepo();
  assert.equal(bcall(dir, ['report-build', '--fast']).status, 0);
  assert.equal(fs.existsSync(outboxPath(dir)), true);
  commitFiles(dir, 'code', { 'src/c.js': 'exports.c = 1;\n' });
  const got = bcall(dir, ['report-build', '--fast']);
  assert.equal(got.status, 1, got.out + got.err);
  assert.equal(got.lines[0],
    'Take "src/c.js" out of the commits since the base: it is not a document file.');
  assert.equal(fs.existsSync(outboxPath(dir)), false);
});

test('report-build --fast: a proposal on the standard track, or none, exits 3 and removes the output', () => {
  const standard = fastRepo({ track: 'Standard track.' });
  assert.equal(bcall(standard.dir, ['report-build']).status, 0);
  const got = bcall(standard.dir, ['report-build', '--fast']);
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[0], 'Run report-build without --fast.');
  assert.equal(fs.existsSync(outboxPath(standard.dir)), false);
  // A proposal in the artifact folder of the session counts as none: the verb uses the folder
  // that qory pulled.
  const none = fastRepo();
  const inputs = path.join(none.dir, '.qory/in/inputs.json');
  const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  data.qory.start_artifacts = path.join(tmp, 'no-proposal');
  fs.mkdirSync(data.qory.start_artifacts, { recursive: true });
  write(none.dir, '.qory/artifacts/proposal/main/v1/proposal.md', PROPOSAL('Fast track: a document. X.'));
  fs.writeFileSync(inputs, JSON.stringify(data));
  const missing = bcall(none.dir, ['report-build', '--fast']);
  assert.equal(missing.status, 3, missing.out + missing.err);
  assert.equal(missing.lines[0], 'Pull the proposal, then run report-build --fast again.');
  // An empty qory.start_artifacts is no folder of a proposal.
  data.qory.start_artifacts = '';
  fs.writeFileSync(inputs, JSON.stringify(data));
  const empty = bcall(none.dir, ['report-build', '--fast']);
  assert.equal(empty.status, 3, empty.out + empty.err);
  assert.equal(empty.lines[0], 'Run report-build --fast in a run that pulled its artifacts.');
});

test('report-build --fast: only the track fast-track of the inputs and a kind in ## Track make the fast track', () => {
  // The same proposal and commit pass with the member track fast-track (the tests before this
  // one). With no member track, with standard, as after a switch to the standard track, with
  // the id fast, and with a fast track that has no kind, the run is on the standard track.
  for (const options of [{ run: null }, { run: 'standard' }, { run: 'fast' },
    { track: 'Fast track.' }]) {
    const { dir } = fastRepo(options);
    const got = bcall(dir, ['report-build', '--fast']);
    assert.equal(got.status, 3, JSON.stringify(options) + got.out + got.err);
    assert.deepEqual(got.lines.slice(0, 2), ['Run report-build without --fast.',
      '  The run is on the standard track: track of inputs.json is not fast-track, or ## Track ' +
      'has no kind.']);
    assert.equal(fs.existsSync(outboxPath(dir)), false);
  }
});

test('report-build --fast: --fast comes first, beside --inputs alone, and never with --drop', () => {
  const { dir } = fastRepo();
  const inputs = path.join(dir, '.qory/in/inputs.json');
  for (const argv of [['--inputs', inputs, '--fast'], ['--fast', '--drop', '--inputs', inputs],
    ['--drop', '--fast', '--inputs', inputs], ['--fast', '--inputs', inputs, 'x'],
    ['--fast', '--fast', '--inputs', inputs]]) {
    assert.equal(bcall(dir, ['report-build']).status, 0, argv.join(' '));
    assert.equal(bcall(dir, ['report-build', ...argv]).status, 2, argv.join(' '));
    assert.equal(fs.existsSync(outboxPath(dir)), false, argv.join(' '));
  }
  // The fix line and the usage show --fast.
  const wrong = bcall(dir, ['report-build', '--fast', '--drop']);
  assert.equal(wrong.status, 2);
  assert.ok(wrong.err.includes('Give report-build only --inputs, with a path, or --fast or --drop ' +
    'first, then --inputs.\n'), wrong.err);
  assert.ok(wrong.err.includes('report-build --fast --inputs <path>'), wrong.err);
});

test('report-build: a commit that git has but cannot walk exits 3 with a fix line, and a commit that git lacks is a lost row', () => {
  const { dir, commits } = buildRepo();
  const file = outboxPath(dir);
  // A middle commit with no object: rev-list of start..HEAD fails.
  const object = path.join(dir, '.git/objects', commits[1].slice(0, 2), commits[1].slice(2));
  fs.chmodSync(object, 0o644);
  fs.rmSync(object);
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 3, got.out + got.err);
  assert.match(got.lines[0], /^Run report-build in a checkout that git can read\.$/);
  assert.match(got.lines[1], /git rev-list failed/);
  assert.equal(fs.existsSync(file), false);
});

// putRound writes the inputs.json and the open-findings.json of a session in a new
// folder, and returns the path of the inputs.json.
function putRound(round) {
  count += 1;
  const folder = path.join(tmp, `in-${count}`);
  write(folder, 'inputs.json', '{"qory":{}}');
  write(folder, 'open-findings.json', JSON.stringify(round));
  return path.join(folder, 'inputs.json');
}

// versionOf adds version 1 of the type with its file to the pulled artifacts of dir.
function versionOf(dir, type, file, text) {
  write(dir, `.qory/artifacts/${type}/main/v1/${file}`, text);
  const index = JSON.parse(fs.readFileSync(path.join(dir, '.qory/artifacts/index.json'), 'utf8'));
  index.artifacts.push({ type, name: 'main', approved_version: null, newest_version: 1,
    versions: [{ id: `ver_${type}`, number: 1, writer: { kind: 'run', run_id: 'run_1' }, files: [] }] });
  write(dir, '.qory/artifacts/index.json', JSON.stringify(index));
}

// LEDGER returns open-findings.json as qory writes it: each of findings, open, of the reviewer
// code-reviewer in the stage build, unless the finding sets its source or state.
const LEDGER = (round, findings) => ({ round, findings: findings.map((one) => ({ stage: 'build',
  source: { kind: 'reviewer', name: 'code-reviewer' }, state: 'open', quote: 'q', problem: 'p',
  fix: 'f', proof: '', disputed: false, replies: [], ...one })) });

// ROUND has two findings of code-reviewer, one of the suite check, and one that is closed.
const ROUND = (round) => LEDGER(round, [
  { id: 'f1', severity: 'blocking', point: 'A | in the point', proof: 'Line 1\nLine 2' },
  { id: 'f2', severity: 'non-blocking', point: 'A second point' },
  { id: 'f3', severity: 'blocking', point: 'The full suite failed.', stage: 'review',
    source: { kind: 'check', name: 'suite' } },
  { id: 'f4', severity: 'blocking', point: 'A fixed point', state: 'fixed' }]);

test('report-build: the latest round is rendered, and the earlier rounds are copied byte for byte from the previous version', () => {
  const { dir } = buildRepo();
  const earlier = '### Round 1\n\nFrozen commit: not rendered by us.\n\n| Finding | Reviewer | Blocking | Proof |\n|---|---|---|---|\n| f1: Old   point | code-reviewer | yes | x |';
  versionOf(dir, 'build-report', 'build-report.md', `## Summary\n\nx\n\n## Review rounds\n\n${earlier}\n\n### Round 2\n\nOld round 2.\n\nThe result of the last round is in the review in Qory Apiary, not in this report.\n\n## Counts\n\nx\n`);
  const inputs = putRound(ROUND(2));
  const got = bcall(dir, ['report-build', '--inputs', inputs]);
  assert.equal(got.status, 0, got.out + got.err);
  const text = reportOf(dir);
  const rounds = text.split('## Review rounds\n\n')[1].split('\n\n## Replies')[0];
  assert.equal(rounds, [
    `${earlier}\n\n### Round 2\n\nReviewers: code-reviewer.\n`,
    '| Finding | Source | Blocking | Proof |',
    '|---|---|---|---|',
    '| f1: A \\| in the point | code-reviewer | yes | Line 1 Line 2 |',
    '| f2: A second point | code-reviewer | no | none |',
    '| f3: The full suite failed. | suite | yes | none |',
    '\nThe result of the last round is in the review in Qory Apiary, not in this report.',
  ].join('\n'));
  assert.match(text, /- \*\*Review rounds\*\*: 2\n/);
  assert.match(text, /- \*\*Returns\*\*: 2\n/);
  // A later session with no open-findings.json keeps every round of the previous version.
  const none = putRound(ROUND(2));
  fs.rmSync(path.join(path.dirname(none), 'open-findings.json'));
  assert.equal(bcall(dir, ['report-build', '--inputs', none]).status, 0);
  assert.match(reportOf(dir), /### Round 2\n\nOld round 2\./);
  // An open-findings.json over 256 KB, 40 findings with a problem of 8,000 characters, renders.
  const large = putRound(LEDGER(2, Array.from({ length: 40 }, (_, at) => ({ id: `f${at + 1}`,
    severity: 'non-blocking', point: `Point ${at + 1}`, problem: 'x'.repeat(8000) }))));
  assert.ok(fs.statSync(path.join(path.dirname(large), 'open-findings.json')).size > 256 * 1024);
  const rendered = bcall(dir, ['report-build', '--inputs', large]);
  assert.equal(rendered.status, 0, rendered.out + rendered.err);
  assert.match(reportOf(dir), /\| f40: Point 40 \| code-reviewer \| no \|/);
  // An open-findings.json one byte over 64 MiB, a sparse file, exits 3 with the fix first.
  const big = putRound(ROUND(2));
  fs.truncateSync(path.join(path.dirname(big), 'open-findings.json'), 64 * 1024 * 1024 + 1);
  const over = bcall(dir, ['report-build', '--inputs', big]);
  assert.equal(over.status, 3, over.out + over.err);
  assert.equal((over.out + over.err).split('\n')[0], 'Shorten the findings file to at most ' +
    '64 MiB: a larger file is not read.');
  assert.match(over.out + over.err, /\n {2}"open-findings\.json" has 67108865 bytes\./);
});

test('check build-report: renders the tables again and refuses a table with one edited cell', () => {
  const { dir } = buildRepo();
  // The lock says that each check failed on the start commit, and `run locked` runs them
  // green on the head.
  assert.equal(call(dir, ['run', 'locked']).status, 0);
  const inputs = putRound(ROUND(1));
  assert.equal(bcall(dir, ['report-build', '--inputs', inputs]).status, 0);
  const file = path.join(dir, '.qory/artifacts/build-report.md');
  const text = reportOf(dir);
  assert.match(text, /\| ac-1: tests\/ac1\.test\.js \| red \| green \|/);
  const check = () => call(dir, ['check', 'build-report', '--inputs', inputs, file]);
  const ok = check();
  assert.equal(ok.status, 0, ok.out + ok.err);
  assert.match(ok.err, /tables from the records/);
  assert.doesNotMatch(ok.err, /were not checked/);
  // git runs with the env of the verb: with a PATH there that has no git, it finds no HEAD.
  const empty = path.join(tmp, `no-git-${process.pid}`);
  fs.mkdirSync(empty, { recursive: true });
  const away = call(dir, ['check', 'build-report', '--inputs', inputs, file],
    { env: { PATH: empty } });
  assert.equal(away.status, 3, away.out + away.err);
  assert.equal(away.lines[0], 'Run the verb in the checkout of the work.', away.out);
  for (const [from, to, section] of [['| red | green |\n| ac-2', '| red | red |\n| ac-2', 'Checks'],
    ['| deliverable:d-1 | 1 |', '| deliverable:d-1 | 2 |', 'Steps'], ['| f2: A second point |', '| f2: A third point |', 'Review rounds'],
    ['** done.', '** finished.', 'Summary'],
    ['- **Returns**: 1', '- **Returns**: 0', 'Counts']]) {
    assert.ok(text.includes(from), from);
    fs.writeFileSync(file, text.replace(from, to));
    const bad = check();
    assert.equal(bad.status, 0, section + bad.out + bad.err);
    assert.match(bad.lines[0], new RegExp(`^Run report-build to write ## ${section} of build-report\\.md again\\.$`));
    assert.equal(bad.lines.length, 2, bad.out);
  }
  // Without --inputs, the sections with the rounds are not compared, and without the
  // ledger nothing is.
  fs.writeFileSync(file, text.replace('| f2: A second point |', '| f2: A third point |'));
  const noInputs = call(dir, ['check', 'build-report', file]);
  assert.equal(noInputs.status, 0);
  assert.match(noInputs.err, /^Summary, Review rounds and Counts were not checked: pass --inputs with the inputs\.json of the session\.$/m);
  assert.doesNotMatch(noInputs.err, /tables from the records/);
  // A person's run, whose qory.start_artifacts is "", has no records of its rounds: the three
  // tables are not compared, even beside an open-findings.json.
  const person = putRound(ROUND(1));
  fs.writeFileSync(person, JSON.stringify({ qory: { run_id: 'run-1', harness_extensions: {},
    start_commits: [], start_artifacts: '' } }));
  for (const [from, to] of [['| f2: A second point |', '| f2: A third point |'],
    ['** done.', '** finished.'], ['- **Returns**: 1', '- **Returns**: 0']]) {
    fs.writeFileSync(file, text.replace(from, to));
    const got = call(dir, ['check', 'build-report', '--inputs', person, file]);
    assert.equal(got.status, 0, from + got.out + got.err);
    assert.ok(got.err.split('\n').includes('Summary, Review rounds and Counts were not checked: ' +
      'a run that a person starts has no records of review rounds.'), got.err);
    assert.doesNotMatch(got.err, /tables from the records/);
  }
  // The other tables are still compared.
  fs.writeFileSync(file, text.replace('| red | green |\n| ac-2', '| red | red |\n| ac-2'));
  answered(call(dir, ['check', 'build-report', '--inputs', person, file]));
  fs.writeFileSync(file, text.replace('- **Returns**: 1', '- **Returns**: 0'));
  fs.rmSync(path.join(dir, '.qory/artifacts/.reports/build-ledger.json'));
  const noLedger = check();
  assert.equal(noLedger.status, 0);
  assert.match(noLedger.err, /^The tables of the report were not checked: the artifact folder has no build-ledger\.json\.$/m);
});

test('check build-report: a criterion finding passes with software-factory', () => {
  const { dir } = buildRepo();
  assert.equal(call(dir, ['run', 'locked']).status, 0);
  const inputs = putRound(LEDGER(1, [{ id: 'f1', severity: 'non-blocking', point: 'A point',
    stage: 'verify', source: { kind: 'criterion', name: 'ac-1' } }]));
  assert.equal(bcall(dir, ['report-build', '--inputs', inputs]).status, 0);
  assert.ok(reportOf(dir).includes('| f1: A point | criterion ac-1 | no | none |'), reportOf(dir));
  const file = path.join(dir, '.qory/artifacts/build-report.md');
  const checked = call(dir, ['check', 'build-report', '--inputs', inputs, file]);
  assert.equal(checked.status, 0, checked.out + checked.err);
  assert.match(checked.err, /tables from the records/);
});

test('report-build: a model that fails the check of the report is unknown in Steps', () => {
  const { dir, ledger } = buildRepo();
  ledger.steps[2].attempts = [{ agent: 'software-developer', role: 'developer',
    tier: 'thinking', model: 'http://models.example/m' }];
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  const inputs = putRound(ROUND(1));
  assert.equal(bcall(dir, ['report-build', '--inputs', inputs]).status, 0);
  assert.ok(reportOf(dir).includes('| developer | thinking | unknown |\n'), reportOf(dir));
  const file = path.join(dir, '.qory/artifacts/build-report.md');
  const checked = call(dir, ['check', 'build-report', '--inputs', inputs, file]);
  assert.equal(checked.status, 0, checked.out + checked.err);
});

test('check build-report: compares the raw text, so a CRLF copy, a trailing space, an extra blank line and a changed heading fail', () => {
  const { dir } = buildRepo();
  const inputs = putRound(ROUND(1));
  assert.equal(bcall(dir, ['report-build', '--inputs', inputs]).status, 0);
  const file = path.join(dir, '.qory/artifacts/build-report.md');
  const text = reportOf(dir);
  const check = () => call(dir, ['check', 'build-report', '--inputs', inputs, file]);
  assert.equal(check().status, 0);
  for (const [name, changed] of [['CRLF', text.replace(/\n/g, '\r\n')],
    ['trailing space', text.replace('| Commit | Role | Tier | Model |\n',
      '| Commit | Role | Tier | Model | \n')],
    ['extra blank line', text.replace('\n\n## Steps', '\n\n\n## Steps')],
    ['no final newline', text.slice(0, -1)],
    ['heading spacing', text.replace('## Summary', '##   Summary')]]) {
    assert.notEqual(changed, text, name);
    fs.writeFileSync(file, changed);
    const bad = check();
    assert.equal(bad.status, 0, name + bad.out + bad.err);
    assert.match(bad.lines[0], /^Run report-build to write ## [A-Za-z ]+ of build-report\.md again\.$/, name);
  }
});

// reportFor runs report-build on a repository with a round of findings and returns the text.
function reportFor(round, left) {
  const { dir } = buildRepo(left);
  const inputs = putRound(round);
  const got = bcall(dir, ['report-build', '--inputs', inputs]);
  assert.equal(got.status, 0, got.out + got.err);
  return { dir, inputs, text: reportOf(dir) };
}

test('report-build: a backslash before a pipe is escaped, an empty proof is none, and a long proof is cut like a point', () => {
  const round = LEDGER(1, [
    { id: 'f1', severity: 'blocking', point: 'a\\|b', proof: '   ' },
    { id: 'f2', severity: 'blocking', point: 'Second', proof: '' },
    { id: 'f3', severity: 'blocking', point: 'Third', proof: 'x'.repeat(600) }]);
  const { text } = reportFor(round);
  assert.ok(text.includes('| f1: a\\\\\\|b | code-reviewer | yes | none |'), text);
  assert.ok(text.includes('| f2: Second | code-reviewer | yes | none |'));
  assert.ok(text.includes(`| f3: Third | code-reviewer | yes | ${'x'.repeat(497)}... |`));
});

test('report-build: a round with no open finding shows No open finding., and criteria and scenarios name ' +
  'their kind', () => {
  const { text } = reportFor(LEDGER(1, [{ id: 'f1', severity: 'blocking', point: 'Closed',
    state: 'dismissed' }]));
  assert.ok(text.includes('### Round 1\n\nNo open finding.\n\nThe result'), text);
  const kinds = reportFor(LEDGER(1, [
    { id: 'f1', severity: 'blocking', point: 'Not met',
      source: { kind: 'criterion', name: 'AC-3' } },
    { id: 'f2', severity: 'blocking', point: 'Failed',
      source: { kind: 'scenario', name: 'scenario-2' } },
    { id: 'f3', severity: 'blocking', point: 'Hook',
      source: { kind: 'hook', name: 'lint-hook' } }])).text;
  assert.ok(kinds.includes(['| f1: Not met | criterion AC-3 | yes | none |',
    '| f2: Failed | scenario scenario-2 | yes | none |', '| f3: Hook | lint-hook | yes | none |']
    .join('\n')), kinds);
});

test('report-build: the closing line of an earlier version is left out of the earlier rounds', () => {
  const { dir } = buildRepo();
  const closing = 'The result of the last round is in the review in Qory Apiary, not in this report.';
  versionOf(dir, 'build-report', 'build-report.md', `## Summary\n\nx\n\n## Review rounds\n\n### Round 1\n\nOld round 1.\n\n${closing}\n\n## Counts\n\nx\n`);
  const inputs = putRound(LEDGER(2, []));
  assert.equal(bcall(dir, ['report-build', '--inputs', inputs]).status, 0);
  const text = reportOf(dir);
  assert.equal(text.split(closing).length, 2);
  assert.ok(text.includes('### Round 1\n\nOld round 1.\n\n### Round 2\n\nNo open finding.\n\n' +
    `${closing}\n\n## Replies`), text);
});

test('report-build: a left-out item loses hidden characters and is cut like a point, so that check build-report passes', () => {
  const left = `Built it.\n\nLeft out:\n- Export \u202edates: nobody reads them.\n- ${'Long item '.repeat(60)}\n- \u202e\n`;
  const { dir } = buildRepo(left);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  const text = reportOf(dir);
  assert.ok(!text.includes('\u202e'));
  const items = text.split('## Left out when each step ended\n\n')[1].trimEnd().split('\n');
  assert.equal(items.length, 2);
  assert.equal(items[0], '- deliverable:d-1: Export dates: nobody reads them.');
  assert.equal([...items[1].slice('- deliverable:d-1: '.length)].length, 500);
  assert.ok(items[1].endsWith('...'));
  const file = path.join(dir, '.qory/artifacts/build-report.md');
  const got = call(dir, ['check', 'build-report', file]);
  assert.equal(got.status, 0, got.out + got.err);
});

// Each item is a kind of content that markdownText refuses in a report, or a form near it.
const REFUSED_ITEMS = [
  ['a path under /Users/', 'Read /Users/jo/app/config.js: it stays.'],
  ['a path under ~/', 'Read ~/app/config.js: it stays.'],
  ['a path under /workspace/', 'Read /workspace/app/config.js: it stays.'],
  ['a path under /qory/', 'Read /qory/app/config.js: it stays.'],
  ['a path under /home/agent/', 'Read /home/agent/app/config.js: it stays.'],
  ['a path under /var/folders/', 'Read /var/folders/ab/cd/T/x.log: it stays.'],
  ['a path under /private/tmp/qory-artifacts', 'Read /private/tmp/qory-artifacts/x.md: it stays.'],
  ['a path under .qory/', 'Read .qory/artifacts/spec.md: it stays.'],
  ['a path under .qory/repositories', 'Read .qory/repositories/web/src/a.js: it stays.'],
  ['a path of Windows', 'Read C:\\Users\\jo\\app\\config.js: it stays.'],
  ['a path under .reports/', 'Read .reports/build-ledger.json: it stays.'],
  ['a bare http link', 'See http://example.com/docs: it stays.'],
  ['a bare ftp link', 'See ftp://example.com/docs: it stays.'],
  ['a bare file link', 'See file:///etc/hosts: it stays.'],
  ['a bare https link', 'See https://example.com/docs: it stays.'],
  ['an http link in Markdown', 'See [docs](http://example.com/docs): it stays.'],
  ['an https link in Markdown', 'See [docs](https://example.com/docs): it stays.'],
  ['a link with a user name', 'See https://jo@example.com/docs: it stays.'],
  ['a relative link in Markdown', 'See [docs](docs/a.md): it stays.'],
  ['an autolink', 'See <https://example.com/docs>: it stays.'],
  ['an image', 'See ![shot](https://example.com/a.png): it stays.'],
  ['a code fence', '```: it stays.'],
  ['a tab', 'Export\tdates: it stays.'],
  ['a null character', 'Export\u0000dates: it stays.'],
  ['a secret form', 'Key sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789: it stays.'],
  ['a pipe and a backslash', 'Export a \\| b \\\\| c: it stays.'],
];

test('report-build: no left-out item makes check build-report refuse the report', () => {
  const failed = [];
  for (const [kind, item] of REFUSED_ITEMS) {
    const { dir } = buildRepo(`Built it.\n\nLeft out:\n- ${item}\n- Plain item: it stays.\n`);
    const made = bcall(dir, ['report-build']);
    assert.equal(made.status, 0, `${kind}: ${made.out}${made.err}`);
    const file = path.join(dir, '.qory/artifacts/build-report.md');
    const got = call(dir, ['check', 'build-report', file]);
    if (got.status !== 0) failed.push(`${kind}: ${got.lines.join(' / ')}`);
  }
  assert.deepEqual(failed, []);
});

test('report-build: a refused left-out item is replaced, and the items beside it stay', () => {
  const left = 'Built it.\n\nLeft out:\n- Read /Users/jo/app/config.js: it stays.\n- Plain item: it stays.\n- See http://example.com/docs: it stays.\n- See https://example.com/docs: it stays.\n';
  const { dir } = buildRepo(left);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(reportOf(dir).endsWith('## Left out when each step ended\n\n' +
    '- deliverable:d-1: Read … it stays.\n' +
    '- deliverable:d-1: Plain item: it stays.\n- deliverable:d-1: See … it stays.\n' +
    '- deliverable:d-1: See https://example.com/docs: it stays.\n'), reportOf(dir));
  assert.equal(call(dir, ['check', 'build-report', path.join(dir, '.qory/artifacts/build-report.md')]).status, 0);
});

test('report-build: a check with not_run, which ran on no start commit, has Start unknown', () => {
  // Catches: a check that the rule of lib/branch-commits.cjs kept from running shown as red at
  // the start.
  const { dir } = buildRepo();
  const file = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete lock.checks[1].failed_with;
  lock.checks[1].not_run = 'branch-commits';
  fs.writeFileSync(file, JSON.stringify(lock));
  const index = path.join(dir, '.qory/artifacts/index.json');
  const listed = JSON.parse(fs.readFileSync(index, 'utf8'));
  for (const version of listed.artifacts.filter((one) => one.type === 'acceptance-lock')
    .flatMap((one) => one.versions)) {
    for (const one of version.files || []) one.sha256 = sha256(file);
  }
  fs.writeFileSync(index, JSON.stringify(listed));
  const made = bcall(dir, ['report-build']);
  assert.equal(made.status, 0, made.out + made.err);
  const text = reportOf(dir);
  assert.ok(text.includes('| ac-1: tests/ac1.test.js | red | unknown |'), text);
  assert.ok(text.includes('| ac-2: tests/ac2.test.js | unknown | unknown |'), text);
});

test('report-build: a check locked as already met has Start green', () => {
  // Catches: a check that passed on the start commit shown as unknown or red at the start.
  const { dir } = buildRepo();
  const file = path.join(dir, '.qory/artifacts/acceptance-lock/main/v1/acceptance-lock.json');
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete lock.checks[1].failed_with;
  lock.checks[1].already_met = true;
  fs.writeFileSync(file, JSON.stringify(lock));
  const index = path.join(dir, '.qory/artifacts/index.json');
  const listed = JSON.parse(fs.readFileSync(index, 'utf8'));
  for (const version of listed.artifacts.filter((one) => one.type === 'acceptance-lock')
    .flatMap((one) => one.versions)) {
    for (const one of version.files || []) one.sha256 = sha256(file);
  }
  fs.writeFileSync(index, JSON.stringify(listed));
  const made = bcall(dir, ['report-build']);
  assert.equal(made.status, 0, made.out + made.err);
  const text = reportOf(dir);
  assert.ok(text.includes('| ac-1: tests/ac1.test.js | red | unknown |'), text);
  assert.ok(text.includes('| ac-2: tests/ac2.test.js | green | unknown |'), text);
});

test('report-build: a criterion that the done row checks has as already met has Start green',
  () => {
    // Catches: a kept check with failed_with that passed on the start commit, and whose
    // criterion the run records as already met, shown as red at the start.
    const { dir, ledger } = buildRepo();
    const { report, ...first } = ledger.steps[0];
    assert.equal(first.state, 'done');
    ledger.steps.unshift({ ...first, id: 'checks', kind: 'checks', commit: first.base,
      lock: 1, already_met: ['ac-2'] });
    write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
    const made = bcall(dir, ['report-build']);
    assert.equal(made.status, 0, made.out + made.err);
    const text = reportOf(dir);
    assert.ok(text.includes('| ac-1: tests/ac1.test.js | red | unknown |'), text);
    assert.ok(text.includes('| ac-2: tests/ac2.test.js | green | unknown |'), text);
  });

test('report-build: the checks column reads the newest clean record of the head, and the counts sum the replays', () => {
  const { dir, ledger } = buildRepo();
  const head = sh(dir, 'rev-parse', 'HEAD');
  const folder = '.qory/artifacts/.reports/runs';
  const record = (name, commit, clean, state, extra = {}) => write(dir, `${folder}/${name}.json`,
    JSON.stringify({ verb: 'run', kind: 'locked', commit, clean,
      checks: [{ criterion: 'ac-1', path: 'tests/ac1.test.js', state }], ...extra }));
  record('a-1', head, true, 'green');
  record('a-2', head, false, 'red');
  record('a-3', 'd'.repeat(40), true, 'red');
  // A record of the second run ran in a copy, so it is no result of the head.
  record('a-4', head, true, 'red', { second_run: true });
  ledger.steps[0].replays = 1;
  ledger.steps[2].replays = 2;
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify(ledger));
  assert.equal(bcall(dir, ['report-build']).status, 0);
  const text = reportOf(dir);
  assert.ok(text.includes('| ac-1: tests/ac1.test.js | red | green |'), text);
  assert.ok(text.includes('| ac-2: tests/ac2.test.js | red | unknown |'), text);
  assert.ok(text.includes('- **Replayed steps**: 3'), text);
});

// ---- report-build: the title, Left out, the output, and the folder ---------------------

const setReport = (dir, report) => {
  const file = path.join(dir, '.qory/artifacts/.reports/build-ledger.json');
  const ledger = JSON.parse(fs.readFileSync(file, 'utf8'));
  ledger.steps[0].report = report;
  fs.writeFileSync(file, JSON.stringify(ledger));
};

test('report-build: a title that qory drops, with U+0600 or U+E0041, gets the fix', () => {
  const { dir } = buildRepo();
  const file = outboxPath(dir);
  for (const [char, code] of [['\u0600', '0600'], ['\u{E0041}', 'E0041']]) {
    write(dir, '.qory/artifacts/.reports/submission.md', TEXT.replace('Add the sum', `Add${char} the sum`));
    const got = bcall(dir, ['report-build']);
    assert.equal(got.status, 0, `${code}: ${got.out}${got.err}`);
    assert.equal(got.lines[0], `Remove U+${code} from the title of submission.md.`);
    assert.equal(got.lines[1], '  qory drops the whole text when its title has a control, ' +
      'invisible or separator character.');
    assert.equal(got.lines.at(-1), 'Wrote no file: 1 finding on submission.md.');
    assert.equal(fs.existsSync(file), false);
  }
  // The joiners U+200C and U+200D of emoji are allowed.
  for (const joiner of ['\u200D', '\u200C']) {
    write(dir, '.qory/artifacts/.reports/submission.md',
      TEXT.replace('Add the sum', `Add${joiner} the sum`));
    assert.equal(bcall(dir, ['report-build']).status, 0);
  }
  // U+2028 is in the schema's pattern too, so it has one finding.
  write(dir, '.qory/artifacts/.reports/submission.md', TEXT.replace('Add the sum', 'Add  the sum'));
  assert.equal(bcall(dir, ['report-build']).lines.at(-1),
    'Wrote no file: 1 finding on submission.md.');
});

test('report-build: spaces after the # of the title are trimmed', () => {
  const { dir } = buildRepo();
  write(dir, '.qory/artifacts/.reports/submission.md', TEXT.replace('# Add', '#   Add'));
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.equal(outboxOf(dir).title, 'Add the sum helper');
});

test('report-build: the parts of the text are not checked', () => {
  const { dir } = buildRepo();
  write(dir, '.qory/artifacts/.reports/submission.md', TEXT
    .replace('\n## Problem', '\nSome words.\n\n## Problem').replace('## Tests', '## Notes'));
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(fs.existsSync(outboxPath(dir)));
});

test('report-build: Left out accepts * bullets, blank lines after the header and **Left out:**', () => {
  const { dir } = buildRepo('Built it.\n\nLeft out:\n\n* Dates: nobody reads them.\n- Retry: it never fails.\n\n## Next\n\nDone.');
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(reportOf(dir).endsWith('## Left out when each step ended\n\n- deliverable:d-1: Dates: nobody reads them.\n- deliverable:d-1: Retry: it never fails.\n'));
  setReport(dir, 'Built it.\n\n**Left out:**\n- Dates: nobody reads them.\n');
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(reportOf(dir).endsWith('## Left out when each step ended\n\n- deliverable:d-1: Dates: nobody reads them.\n'));
  setReport(dir, 'Built it.\n\n**Left out:** none\n');
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.doesNotMatch(reportOf(dir), /Left out/);
});

test('report-build: a row whose report has no Left out: line has no item and no finding', () => {
  const { dir } = buildRepo('Built it. Nothing else to say.');
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.doesNotMatch(reportOf(dir), /Left out/);
});

// UNREAD is the item that report-build renders for a row with a list that it cannot read.
const UNREAD = '- deliverable:d-1: a list that this report cannot show';

// unreadable runs report-build on a row whose report has a list that it cannot read, after
// an earlier run wrote the output file, and checks that the run goes on, renders the
// placeholder line and that check build-report accepts the report.
function unreadable(report, items = []) {
  const { dir } = buildRepo();
  const file = outboxPath(dir);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  fs.rmSync(path.join(dir, '.qory/artifacts/build-report.md'));
  setReport(dir, report);
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.equal(fs.existsSync(file), true);
  const left = reportOf(dir).split('## Left out when each step ended\n\n')[1];
  assert.equal(left, `${[...items.map((item) => `- deliverable:d-1: ${item}`), UNREAD].join('\n')}\n`);
  const checked = call(dir, ['check', 'build-report', path.join(dir, '.qory/artifacts/build-report.md')]);
  assert.equal(checked.status, 0, checked.out + checked.err);
}

test('report-build: an indented bullet after Left out: renders the placeholder line', () => {
  unreadable('Built it.\n\nLeft out:\n  - Dates: nobody reads them.\n');
});

test('report-build: an item of Left out that goes on on indented lines is one item', () => {
  const { dir } = buildRepo('Built it.\n\nLeft out:\n- Dates: nobody\n  reads\n  them yet.\n- Retry: it never fails.\n');
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(reportOf(dir).endsWith('## Left out when each step ended\n\n- deliverable:d-1: Dates: nobody reads them yet.\n- deliverable:d-1: Retry: it never fails.\n'), reportOf(dir));
});

test('report-build: Left out: none followed by items renders the placeholder line', () => {
  unreadable('Built it.\n\nLeft out: none\n- Dates: nobody reads them.\n');
});

test('report-build: text after Left out: that is not none, and a header with no item, render the placeholder line', () => {
  unreadable('Built it.\n\nLeft out: Dates.\n');
  unreadable('Built it.\n\nLeft out:\nDone.\n');
});

test('report-build: a readable list beside an unreadable one keeps its items', () => {
  unreadable('Built it.\n\nLeft out:\n- Dates: nobody reads them.\n\n## More\n\nLeft out:\n  - Retry: it never fails.\n',
    ['Dates: nobody reads them.']);
});

test('report-build: Left out skips blank lines between items and before a heading or the end', () => {
  const { dir } = buildRepo('Built it.\n\nLeft out:\n- Dates: nobody reads them.\n\n- Retry: it never fails.\n\n## Next\n\nText.\n');
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(reportOf(dir).endsWith('## Left out when each step ended\n\n- deliverable:d-1: Dates: nobody reads them.\n- deliverable:d-1: Retry: it never fails.\n'));
  setReport(dir, 'Built it.\n\nLeft out:\n- Dates: nobody reads them.\n\n\n');
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.ok(reportOf(dir).endsWith('## Left out when each step ended\n\n- deliverable:d-1: Dates: nobody reads them.\n'));
});

test('report-build: a line that is not an item after an item renders the placeholder line', () => {
  unreadable('Built it.\n\nLeft out:\n- Dates: nobody reads them.\nMore.\n');
  unreadable('Built it.\n\nLeft out:\n- Dates: nobody reads them.\n\nA plain paragraph.\n');
  unreadable('Built it.\n\nLeft out:\n- Dates: nobody reads them.\n\n- Retry: it never fails.\n\nDone.\n');
});

test('report-build: a header in another spelling renders the placeholder line', () => {
  for (const header of ['**Left out**:', 'left out:', '  Left out:', '## Left out', '### Left out:']) {
    unreadable(`Built it.\n\n${header}\n- Dates: nobody reads them.\n`);
  }
});

test('report-build: a sentence with the words left out is not a header', () => {
  const { dir } = buildRepo('Nothing was left out: the plan is built.\n');
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.doesNotMatch(reportOf(dir), /Left out/);
});

test('report-build: a merge commit in the range of a row has an entry, and so do the commits of its side', () => {
  const { dir, start, commits, ledger } = buildRepo();
  const branch = sh(dir, 'symbolic-ref', '--short', 'HEAD');
  sh(dir, 'checkout', '-q', '-b', 'side', commits[0]);
  const side = commitFiles(dir, 'side', { 'src/side.js': 'exports.s = 1;\n' });
  sh(dir, 'checkout', '-q', branch);
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'merge', '--no-ff', '-q', '-m', 'merge', side);
  const merge = sh(dir, 'rev-parse', 'HEAD');
  assert.equal(sh(dir, 'rev-list', '--parents', '-1', merge).split(' ').length, 3);
  const row = { ...ledger.steps[0], id: 'fix:f9', base: start, commit: merge };
  write(dir, '.qory/artifacts/.reports/build-ledger.json', JSON.stringify({ steps: [row], escalations: [] }));
  assert.equal(bcall(dir, ['report-build']).status, 0);
  const { steps } = outboxOf(dir);
  assert.deepEqual(steps.map((one) => one.commit).sort(), [...commits, side, merge].sort());
  assert.deepEqual([...new Set(steps.map((one) => one.step))], ['fix:f9']);
  // The list is oldest first: the commits of the range, then the merge.
  assert.equal(steps.at(-1).commit, merge);
});

test('report-build: after a reset, a commit of a row that HEAD cannot reach has no entry', () => {
  const { dir, commits } = buildRepo();
  sh(dir, 'reset', '-q', '--hard', commits[0]);
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual(outboxOf(dir).steps, [{ commit: commits[0], step: 'deliverable:d-1' }]);
});

test('report-build: a submission.md that is a symbolic link, or has over 262144 bytes, writes no file', () => {
  const { dir } = buildRepo();
  const file = outboxPath(dir);
  const text = path.join(dir, '.qory/artifacts/.reports/submission.md');
  const refused = () => {
    const got = bcall(dir, ['report-build']);
    assert.equal(got.status, 0, got.out + got.err);
    assert.equal(got.lines[0], 'Write submission.md as a file of at most 256 KB.');
    assert.equal(fs.existsSync(file), false);
    assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/build-report.md')), false);
  };
  const real = path.join(tmp, `real-${++count}.md`);
  fs.writeFileSync(real, TEXT);
  fs.rmSync(text);
  fs.symlinkSync(real, text);
  refused();
  fs.rmSync(text);
  fs.writeFileSync(text, `${TEXT}${'x'.repeat(262145 - TEXT.length)}`);
  assert.equal(fs.statSync(text).size, 262145);
  refused();
});

// manyCommits adds count empty commits to dir with git fast-import, moves HEAD to the last one,
// and returns it. A ledger row over them lists each commit in the output.
function manyCommits(dir, count) {
  const parts = [];
  for (let at = 0; at < count; at += 1) {
    parts.push('commit refs/heads/many', 'committer t <t@example.com> 1700000000 +0000',
      'data 1', 'x');
    if (at === 0) parts.push(`from ${sh(dir, 'rev-parse', 'HEAD')}`);
    parts.push('');
  }
  const ran = childProcess.spawnSync('git', ['-C', dir, 'fast-import', '--quiet'],
    { input: parts.join('\n'), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.equal(ran.status, 0, ran.stderr);
  sh(dir, 'reset', '-q', '--hard', 'refs/heads/many');
  return sh(dir, 'rev-parse', 'HEAD');
}

test('report-build: a link in the outbox folder, its parent or the folder pull-request exits 3, ' +
  'no file', () => {
  for (const where of ['inside', 'outside']) {
    for (const place of ['outbox', 'parent', 'type']) {
      const { dir } = buildRepo();
      const target = where === 'inside' ? path.join(dir, `linked-${place}`)
        : path.join(tmp, `outside-${++count}`);
      fs.mkdirSync(target);
      // The link is the outbox folder, the folder above it, or the folder of the type.
      let outbox = outboxFolder(dir);
      if (place === 'outbox') {
        fs.symlinkSync(target, outbox);
      } else if (place === 'parent') {
        fs.symlinkSync(target, path.join(dir, '.qory/box'));
        outbox = path.join(dir, '.qory/box/outbox');
      } else {
        fs.mkdirSync(outbox);
        fs.symlinkSync(target, path.join(outbox, 'pull-request'));
      }
      const name = `${where} ${place}`;
      const got = bcall(dir, ['report-build'], { outbox });
      assert.equal(got.status, 3, `${name}: ${got.out}${got.err}`);
      assert.equal(got.lines[0], 'Remove the link in the path of the outbox.', name);
      assert.deepEqual(fs.readdirSync(target), [], name);
      assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/build-report.md')), false, name);
      assert.deepEqual(fs.readdirSync(path.join(dir, '.qory/artifacts'))
        .filter((file) => file.endsWith('.tmp')), [], name);
    }
  }
});

test('report-build --drop and the cleanup on failure remove no file in a folder that a link ' +
  'moves out of the outbox', () => {
  const { dir } = buildRepo();
  const outside = path.join(tmp, `outside-${++count}`);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'pull-request.json'), '{}\n');
  fs.mkdirSync(outboxFolder(dir), { recursive: true });
  fs.symlinkSync(outside, path.join(outboxFolder(dir), 'pull-request'));
  const dropped = bcall(dir, ['report-build', '--drop']);
  assert.equal(dropped.status, 3, dropped.out + dropped.err);
  assert.match(dropped.err, /^Remove the link in the path of the outbox by hand\.\n.* is a link/);
  assert.equal(fs.existsSync(path.join(outside, 'pull-request.json')), true);
  const failed = bcall(dir, ['report-build', '--bad']);
  assert.equal(failed.status, 2, failed.out + failed.err);
  assert.equal(fs.existsSync(path.join(outside, 'pull-request.json')), true);
});

test('report-build: qory.outbox missing or relative exits 3, writes no file and no report, and ' +
  'removes an earlier output only through a valid qory.outbox', () => {
  const { dir } = buildRepo();
  const file = outboxPath(dir);
  const report = path.join(dir, '.qory/artifacts/build-report.md');
  assert.equal(bcall(dir, ['report-build']).status, 0);
  const raw = fs.readFileSync(file, 'utf8');
  fs.rmSync(report);
  for (const value of [undefined, '', '.qory/outbox', 'outbox', 5, null]) {
    // The old variable QORY_OUTBOX is no fallback.
    const got = bcall(dir, ['report-build'],
      { outbox: value, env: { QORY_OUTBOX: outboxFolder(dir) } });
    assert.equal(got.status, 3, `${value}: ${got.out}${got.err}`);
    assert.equal(got.lines[0],
      'Set qory.outbox in the inputs file to the absolute path of the outbox folder.');
    assert.equal(got.lines[1], value === undefined ? '  The inputs file has no qory.outbox.'
      : '  qory.outbox of the inputs file is not an absolute path.', String(value));
    assert.equal(fs.existsSync(report), false, String(value));
    // The output of the earlier run is at the old place and stays: no qory.outbox leads to it.
    assert.equal(fs.readFileSync(file, 'utf8'), raw, String(value));
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['pull-request.json']);
    assert.deepEqual(fs.readdirSync(path.join(dir, '.qory/artifacts'))
      .filter((name) => name.endsWith('.tmp')), []);
  }
  // A relative qory.outbox makes no file in the working folder either.
  assert.equal(fs.existsSync(path.join(dir, 'outbox')), false);
  assert.equal(fs.existsSync(path.join(dir, '.qory/outbox/.qory')), false);
  // A call with a valid qory.outbox that fails removes the earlier output.
  assert.equal(bcall(dir, ['report-build', '--bad'], { outbox: outboxFolder(dir) }).status, 2);
  assert.equal(fs.existsSync(file), false);
});

test('report-build: no --inputs, or an inputs file that is missing or no object, exits 3 ' +
  'and writes no file', () => {
  const { dir } = buildRepo();
  const report = path.join(dir, '.qory/artifacts/build-report.md');
  const none = call(dir, ['report-build'], { env: { QORY_OUTBOX: outboxFolder(dir) } });
  assert.equal(none.status, 3, none.out + none.err);
  assert.equal(none.lines[0], 'Give --inputs the inputs.json that qory wrote for the run.');
  assert.equal(none.lines[1], '  The outbox folder is set in qory.outbox of that file.');
  const missing = call(dir, ['report-build', '--inputs', path.join(dir, 'none.json')]);
  assert.equal(missing.status, 3, missing.out + missing.err);
  assert.equal(missing.lines[0], 'Give --inputs the inputs.json that qory wrote for the run.');
  assert.match(missing.lines[1], /^ {2}".+" does not exist\.$/);
  write(dir, 'list.json', '[1]');
  const list = call(dir, ['report-build', '--inputs', path.join(dir, 'list.json')]);
  assert.equal(list.status, 3, list.out + list.err);
  assert.equal(list.lines[1], '  It is a list, not an object.');
  assert.equal(fs.existsSync(report), false);
  assert.equal(fs.existsSync(outboxFolder(dir)), false);
});

test('report-build --drop with no qory.outbox removes nothing and exits 0', () => {
  const { dir } = buildRepo();
  const file = outboxPath(dir);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  const got = bcall(dir, ['report-build', '--drop'], { outbox: undefined });
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual(got.lines,
    ['No output file at <outbox>/pull-request/pull-request.json to remove.']);
  assert.equal(fs.existsSync(file), true);
});

test('report-build --drop with no --inputs or a relative qory.outbox removes nothing and ' +
  'exits 3', () => {
  const { dir } = buildRepo();
  const file = outboxPath(dir);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  const none = call(dir, ['report-build', '--drop'], { env: { QORY_OUTBOX: outboxFolder(dir) } });
  assert.equal(none.status, 3, none.out + none.err);
  assert.match(none.err, /^Give --inputs the inputs\.json that qory wrote for the run\.\n/);
  const relative = bcall(dir, ['report-build', '--drop'], { outbox: 'outbox' });
  assert.equal(relative.status, 3, relative.out + relative.err);
  assert.match(relative.err, /^Set qory\.outbox in the inputs file to the absolute path /);
  assert.equal(fs.existsSync(file), true);
});

test('report-build: an output over 786432 bytes exits 3 with the split fix, writes no file, ' +
  'and removes an earlier output', () => {
  const { dir, commits, ledger } = buildRepo();
  const file = outboxPath(dir);
  const report = path.join(dir, '.qory/artifacts/build-report.md');
  assert.equal(bcall(dir, ['report-build']).status, 0);
  assert.equal(fs.existsSync(file), true);
  fs.rmSync(report);
  // One row over 7500 commits: each entry has about 108 bytes, so the output has over 810000.
  const tip = manyCommits(dir, 7500);
  const big = { ...ledger.steps[1], id: `fix:${'a'.repeat(40)}`, base: commits[2], commit: tip };
  write(dir, '.qory/artifacts/.reports/build-ledger.json',
    JSON.stringify({ steps: [...ledger.steps, big], escalations: [] }));
  const got = bcall(dir, ['report-build']);
  assert.equal(got.status, 3, got.out.slice(0, 300) + got.err.slice(0, 300));
  assert.match(got.lines[0],
    /^Build the change in fewer commits: steps has \d+ entries and the output \d{6,} bytes\.$/);
  assert.equal(got.lines[1], '  <outbox>/pull-request/pull-request.json has at most 786432 ' +
    'bytes, and no step of the session can shorten the list of commits.');
  assert.equal(fs.existsSync(file), false);
  assert.equal(fs.existsSync(report), false);
  assert.deepEqual(fs.readdirSync(path.join(dir, '.qory/artifacts'))
    .filter((name) => name.endsWith('.tmp')), []);
});

test('report-build --drop removes the output file only, and exits 2 with another argument', () => {
  const { dir } = buildRepo();
  const file = outboxPath(dir);
  assert.equal(bcall(dir, ['report-build']).status, 0);
  const built = reportOf(dir);
  const got = bcall(dir, ['report-build', '--drop']);
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual(got.lines, ['Removed the output file.']);
  assert.equal(fs.existsSync(file), false);
  assert.equal(reportOf(dir), built);
  assert.deepEqual(bcall(dir, ['report-build', '--drop']).lines,
    ['No output file at <outbox>/pull-request/pull-request.json to remove.']);
  assert.equal(bcall(dir, ['report-build', '--drop']).status, 0);
  assert.equal(bcall(dir, ['report-build', '--drop', 'x']).status, 2);
});

// ---- Build's commits in the checkout ---------------------------------------------------

// branchHome returns the env of a session whose $QORY_HARNESS_HOME/inputs.json has qory with
// run_id run_1, as qory writes it, with no QORY_RUN_ID, as the rule of lib/branch-commits.cjs
// reads it.
function branchHome(qory) {
  files += 1;
  const home = path.join(tmp, `branch-${files}`);
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: {
    run_id: 'run_1', harness_extensions: {}, start_artifacts: '', ...qory } }));
  return { QORY_HARNESS_HOME: home };
}

// homeInputs returns --inputs with the inputs.json of the harness home of env, as the skills
// give it in a run: a verb that reads the build plan stops in a run without it.
const homeInputs = (env) => ['--inputs', path.join(env.QORY_HARNESS_HOME, 'inputs.json')];

// QUIET is a test tool that prints nothing: `node tool/quiet.js <file>...` runs each file, and
// only out/junit.xml has the message of a test that failed.
const QUIET = `
const fs = require('fs');
const path = require('path');
const cases = process.argv.slice(2).map((file) => {
  let why = '';
  try { require(path.resolve(file)); } catch (error) { why = error.message; }
  return '<testcase name="' + file + '" file="' + file + '">' +
    (why ? '<failure message="' + why + '"/>' : '') + '</testcase>';
});
const xml = '<testsuites><testsuite name="t">' + cases.join('') + '</testsuite></testsuites>';
fs.mkdirSync('out', { recursive: true });
if (process.env.FAKE_LINK) {
  fs.writeFileSync(process.env.FAKE_LINK, xml);
  fs.rmSync('out/junit.xml', { force: true });
  fs.symlinkSync(process.env.FAKE_LINK, 'out/junit.xml');
} else fs.writeFileSync('out/junit.xml', xml);
process.exitCode = xml.includes('<failure') ? 1 : 0;
`;
const QUIET_ROW = PLAN({ targeted: '| targeted | `node tool/quiet.js` | `**` | ' +
  '`out/junit.xml` | junit | none | repository: `package.json` |' });
const throws = (message) => `throw new Error('${message}');\n`;

// readResults returns the texts of the files that the line "Read the test results in" of got
// names, in the artifact folder of dir, or null with no such line.
function readResults(dir, got) {
  const at = got.lines.findIndex((line) => line.startsWith('Read the test results in '));
  if (at === -1) return null;
  const [, one] = /^Read the test results in \.reports\/runs\/(\S+)\.$/.exec(got.lines[at]) || [];
  const names = one ? [one] : [];
  if (!one) {
    assert.equal(got.lines[at], 'Read the test results in these files of .reports/runs/:');
    for (const line of got.lines.slice(at + 1)) {
      if (!line.startsWith('  ')) break;
      names.push(line.trim());
    }
  }
  return names.map((name) =>
    fs.readFileSync(path.join(dir, '.qory/artifacts/.reports/runs', name), 'utf8'));
}

test('a red check whose tool prints nothing names a file with the cause', () => {
  // Catches: a Result file that the check removes, or that a rerun, the next check or the
  // put-back of a tracked file overwrites, with the only text on why a test failed.
  const dir = checkout(QUIET_ROW);
  const web = path.join(dir, '.qory/repositories/example-org/web');
  fs.mkdirSync(web, { recursive: true });
  sh(web, 'init', '-q');
  const quiet = { 'tool/quiet.js': QUIET };
  const commit = commitFiles(dir, 'checks', { ...quiet, 'tests/one.test.js': throws('one is 3'),
    'tests/two.test.js': throws('two is 4'), 'tests/ok.test.js': '' });
  const start = commitFiles(web, 'checks', { ...quiet, 'tests/web.test.js': throws('web is 5') });
  const targeted = (...given) => call(dir, ['run', 'targeted', ...given]);
  const one = targeted('tests/one.test.js', 'tests/two.test.js');
  assert.equal(one.status, 0, one.out);
  // Nothing else says why. The line names the file of the first run, which has every failed
  // test, and each run alone has a file of its own in the record.
  const record = lastRecord(dir);
  const runs = path.join(dir, '.qory/artifacts/.reports/runs');
  assert.doesNotMatch(one.out + record.logs.map((log) =>
    fs.readFileSync(path.join(runs, log), 'utf8')).join(''), /is [34]/);
  assert.equal(fs.existsSync(path.join(dir, 'out/junit.xml')), false);
  const whys = (texts) => texts.map((text) => text.match(/\w+ is \d/g));
  assert.deepEqual(whys(readResults(dir, one)), [['one is 3', 'two is 4']]);
  assert.deepEqual(whys(record.result_files.map((name) =>
    fs.readFileSync(path.join(runs, name), 'utf8'))),
  [['one is 3', 'two is 4'], ['one is 3'], ['two is 4']]);
  assert.match(one.lines.at(-2), /^The output and the record are in /);
  // A green check prints nothing new, and its record lists the file.
  const green = targeted('tests/ok.test.js');
  assert.match(green.lines.at(-1), /: green, 1 test\.$/);
  assert.equal(readResults(dir, green), null);
  assert.match(fs.readFileSync(path.join(runs, lastRecord(dir).result_files[0]), 'utf8'),
    /tests\/ok\.test\.js/);
  // run locked has a file for each check, also in a further repository.
  lockOf(dir, [{ commit, checks: [
    ...['one', 'ok', 'two'].map((name, at) => ({ criterion: `ac-${at + 1}`,
      path: `tests/${name}.test.js`, command: `node tool/quiet.js tests/${name}.test.js` })),
    { criterion: 'ac-4', repository: 'example-org/web', path: 'tests/web.test.js',
      command: 'node tool/quiet.js tests/web.test.js' }] }]);
  const locked = call(dir, ['run', 'locked', '--inputs', inputsFile({ qory: {
    harness_extensions: {}, start_commits: [{ path: dir, commit }, { path: web, commit: start }],
  } })]);
  assert.deepEqual(whys(readResults(dir, locked)), [['one is 3'], ['two is 4'], ['web is 5']]);
  assert.equal(lastRecord(dir).checks.filter((check) => check.result_file).length, 4);
  // An ignored and a tracked Result file stay where they are, and the line comes too.
  write(dir, '.gitignore', '.qory/\nout/\n');
  assert.deepEqual(whys(readResults(dir, targeted('tests/one.test.js'))), [['one is 3']]);
  assert.ok(fs.existsSync(path.join(dir, 'out/junit.xml')));
  write(dir, '.gitignore', '.qory/\n');
  commitFiles(dir, 'results', { 'out/junit.xml': '<testsuites/>\n' });
  assert.deepEqual(whys(readResults(dir, targeted('tests/two.test.js'))), [['two is 4']]);
  assert.equal(fs.readFileSync(path.join(dir, 'out/junit.xml'), 'utf8'), '<testsuites/>\n');
});

test('a Result file behind a link gets no copy, and no line names it', () => {
  // Catches: a copy that follows a link out of the checkout, on the file or on its folder.
  const dir = checkout(QUIET_ROW);
  commitFiles(dir, 'checks', { 'tool/quiet.js': QUIET, 'tests/one.test.js': throws('one is 3') });
  const outside = path.join(tmp, `outside-${files += 1}`);
  fs.mkdirSync(outside);
  const run = (env = {}) => {
    const got = call(dir, ['run', 'targeted', 'tests/one.test.js'], { env });
    assert.match(got.lines.at(-1), /: red/, got.out);
    assert.equal(readResults(dir, got), null);
    assert.equal(lastRecord(dir).result_files, undefined);
  };
  run({ FAKE_LINK: path.join(outside, 'file.xml') });
  fs.rmSync(path.join(dir, 'out'), { recursive: true, force: true });
  fs.symlinkSync(outside, path.join(dir, 'out'));
  run();
});

test('the test command of qory.yaml keeps the Result file that it wrote', () => {
  // Catches: a red run of the fast track, which reads no Result file, whose cause goes with it.
  const dir = checkout(null);
  commitFiles(dir, 'checks', { 'tool/quiet.js': QUIET, 'tests/one.test.js': throws('one is 3') });
  const home = fetchHome(JSON.parse(fs.readFileSync(proposed(dir, proposalText(FAST_TRACK, [
    '| targeted | `node tool/quiet.js` | `**` | `out/junit.xml` | junit | none | repository: ' +
      '`package.json` |']), { commands: { test: 'node tool/quiet.js tests/one.test.js' } }),
  'utf8')));
  const got = call(dir, ['run', 'targeted', '--inputs', home.inputs], { plugin: home.plugin,
    env: home.env });
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /: red/);
  assert.match(readResults(dir, got).join(), /one is 3/);
  assert.equal(fs.existsSync(path.join(dir, 'out/junit.xml')), false);
});

// The fix and the cause of run targeted and run locked off the base.
const OFF_TARGETED = 'Write each check with "not_run": "branch-commits", and run none: Verify ' +
  'runs each check first.';
const OFF_LOCKED = 'Run no check on this checkout: Verify runs the locked checks first.';
// The last line of such a stop in a workflow that branch-commits.json lists, which expects it.
const RAN_NOTHING = 'Ran no check, so nothing passed or failed.';
const offCause = (start, base) => (start === 'unknown'
  ? '  inputs.json lists no start commit for the folder of this call, so the checkout can have ' +
    'Build\'s commits.'
  : `  The start commit is ${start}, and the commit where the work branch was cut is ${base}: the ` +
    'checkout can have Build\'s commits.');

test('run targeted and run locked: off the base, the workflows of branch-commits.json run ' +
  'no check', () => {
  // Catches: a check that runs code of Build's commits before the lock exists, a rule that
  // reads the checkout in place of inputs.json, and a rule that covers another workflow.
  const dir = lockedCheckout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  const other = 'b'.repeat(40);
  const base = { commit: head, tree: 'c'.repeat(40) };
  const entry = [{ path: dir, commit: head }];
  const named = { name: 'write-acceptance-checks', judges: true };
  const cases = [
    ['on the base', { workflow: named, branch_base: base, start_commits: entry }, null],
    ['off the base', { workflow: named, branch_base: { ...base, commit: other },
      start_commits: entry }, [head.slice(0, 12), other.slice(0, 12)]],
    ['no branch_base', { workflow: named, start_commits: entry },
      [head.slice(0, 12), 'unknown']],
    ['no entry of the checkout', { workflow: named, branch_base: base,
      start_commits: [{ path: path.join(tmp, 'elsewhere'), commit: head }] },
    ['unknown', head.slice(0, 12)]],
    // With neither, the two missing commits are no match.
    ['no branch_base and no entry of the checkout', { workflow: named,
      start_commits: [{ path: path.join(tmp, 'elsewhere'), commit: head }] },
    ['unknown', 'unknown']],
    ['a malformed branch_base', { workflow: named, branch_base: head, start_commits: entry },
      [head.slice(0, 12), 'unknown']],
    ['a workflow with no name', { workflow: { judges: true }, branch_base: { ...base,
      commit: other }, start_commits: entry }, [head.slice(0, 12), other.slice(0, 12)]],
    // A workflow that is no map, and a name that is no string, have no name: the rule applies.
    ['a workflow of null', { workflow: null, branch_base: { ...base, commit: other },
      start_commits: entry }, [head.slice(0, 12), other.slice(0, 12)]],
    ['a name that is no string', { workflow: { name: 5 }, branch_base: { ...base,
      commit: other }, start_commits: entry }, [head.slice(0, 12), other.slice(0, 12)]],
    ['a short start commit', { workflow: named, branch_base: base,
      start_commits: [{ path: dir, commit: head.slice(0, 12) }] }, ['unknown', head.slice(0, 12)]],
    ['another workflow', { workflow: { name: 'implement-plan' }, branch_base: { ...base,
      commit: other }, start_commits: entry }, null],
    ['no workflow', { branch_base: { ...base, commit: other }, start_commits: entry }, null],
    // A run with no work branch: no start commits and no branch_base, so no commit of Build.
    ['a run with no work branch', { workflow: named, start_commits: [] }, null],
    // A branch whose base qory could not find keeps the rule, though the list is empty.
    ['no entry and a branch_base', { workflow: named, branch_base: base, start_commits: [] },
      ['unknown', head.slice(0, 12)]],
  ];
  // served returns the env of branchHome with a qory on PATH that serves the lock of dir, as
  // run locked in a run pulls it.
  const served = (qory) => {
    const run = verifyRun(dir, { steps: false, review: false });
    fs.writeFileSync(path.join(run.home, 'inputs.json'), JSON.stringify({ qory: {
      run_id: 'run_1', harness_extensions: {}, start_artifacts: '', ...qory } }));
    const env = { ...run.env };
    delete env.QORY_RUN_ID;
    return env;
  };
  for (const [what, qory, off] of cases) {
    const env = off ? branchHome(qory) : served(qory);
    const hadRuns = fs.existsSync(path.join(dir, '.qory/artifacts/.reports/runs'));
    // A stop of the rule comes before the stop of no --inputs.
    const targeted = call(dir, ['run', 'targeted', 'tests/ac1.test.js',
      ...(off ? [] : homeInputs(env))], { env });
    const locked = call(dir, ['run', 'locked'], { env });
    if (off) {
      // Catches: an expected stop that the run page shows as a failed step, an exit 0 whose
      // text does not say that nothing ran, and an exit 0 in a workflow with no name, whose
      // session can read it as a check that passed.
      const expected = qory.workflow === named;
      const end = expected ? [RAN_NOTHING] : [];
      assert.equal(targeted.status, expected ? 0 : 3, `${what}: ${targeted.out}`);
      assert.deepEqual(targeted.lines, [OFF_TARGETED, offCause(...off), ...end], what);
      assert.equal(locked.status, expected ? 0 : 3, `${what}: ${locked.out}`);
      assert.deepEqual(locked.lines, [OFF_LOCKED, offCause(...off), ...end], what);
      assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/.reports/runs')), hadRuns, what);
    } else {
      assert.equal(targeted.status, 0, `${what}: ${targeted.out}`);
      assert.equal(locked.status, 0, `${what}: ${locked.out}`);
    }
  }
  // With no inputs.json in the harness home, both run as before.
  const empty = path.join(tmp, `branch-empty-${files += 1}`);
  fs.mkdirSync(empty);
  for (const kind of ['targeted', 'locked']) {
    const got = call(dir, ['run', kind], { env: { QORY_HARNESS_HOME: empty } });
    assert.equal(got.status, 0, `${kind}: ${got.out}`);
  }
});

test('run targeted and run locked: off the base, the build ledger decides whether Build ' +
  'ran', () => {
  // Catches: a start commit that holds only commits of steps that are not Build's, such as the
  // commit of the changes that a failed step checks left, taken for Build's commits, so that no
  // check fails before the change; a row of Build, also a failed one with no commit, or a
  // ledger that resume did not read, that lets a check run code of the change; and a stop that
  // ends with the line of an input that could not be read.
  const dir = lockedCheckout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  const other = 'b'.repeat(40);
  const qory = { workflow: { name: 'write-acceptance-checks' },
    branch_base: { commit: other, tree: 'c'.repeat(40) },
    start_commits: [{ path: dir, commit: head }] };
  const run = verifyRun(dir, { steps: false });
  fs.writeFileSync(path.join(run.home, 'inputs.json'), JSON.stringify({ qory: {
    run_id: 'run_1', harness_extensions: {}, start_artifacts: '', ...qory } }));
  const env = { ...run.env };
  delete env.QORY_RUN_ID;
  const reports = path.join(dir, '.qory/artifacts/.reports');
  const mark = path.join(reports, 'ledger.json');
  const ledger = path.join(reports, 'build-ledger.json');
  const leftovers = [['plan', 'done'], ['checks', 'failed']];
  for (const [what, rows, marked, runs] of [
    ['leftovers of plan and checks only', leftovers, true, true],
    ['no ledger after resume', null, true, true],
    ['a done step of Build', [...leftovers, ['deliverable:d-1', 'done', other]], true, false],
    ['a failed step of Build', [...leftovers, ['fix:f1', 'failed']], true, false],
    ['a running step of Build', [['small-change', 'running']], true, false],
    ['no mark of resume', leftovers, false, false],
    ['a ledger that breaks its schema', [], true, false],
  ]) {
    fs.rmSync(reports, { recursive: true, force: true });
    if (rows === null) fs.mkdirSync(reports, { recursive: true });
    else if (rows.length) ledgerOf(dir, rows);
    else write(reports, 'build-ledger.json', '{"steps":[{"id":"plan"}]}');
    if (marked) fs.writeFileSync(mark, '{}');
    assert.equal(fs.existsSync(ledger), rows !== null, what);
    const targeted = call(dir, ['run', 'targeted', 'tests/ac1.test.js', ...homeInputs(env)],
      { env });
    const locked = call(dir, ['run', 'locked'], { env });
    if (runs) {
      assert.equal(targeted.status, 0, `${what}: ${targeted.out}`);
      assert.equal(locked.status, 0, `${what}: ${locked.out}`);
    } else {
      const cause = offCause(head.slice(0, 12), other.slice(0, 12));
      assert.equal(targeted.status, 0, `${what}: ${targeted.out}`);
      assert.deepEqual(targeted.lines, [OFF_TARGETED, cause, RAN_NOTHING], what);
      assert.equal(locked.status, 0, `${what}: ${locked.out}`);
      assert.deepEqual(locked.lines, [OFF_LOCKED, cause, RAN_NOTHING], what);
      assert.equal(fs.existsSync(path.join(reports, 'runs')), false, what);
    }
  }
});

test('run targeted in a review session off the base: the review session comes first', () => {
  // Catches: the stop of the rule before the stop of a review session, whose line names the
  // session that runs no command.
  const dir = lockedCheckout();
  const run = verifyRun(dir, { review: true });
  const file = path.join(run.home, 'inputs.json');
  const inputs = JSON.parse(fs.readFileSync(file, 'utf8'));
  inputs.qory.workflow = { name: 'write-acceptance-checks' };
  inputs.qory.branch_base = { commit: 'b'.repeat(40), tree: 'c'.repeat(40) };
  fs.writeFileSync(file, JSON.stringify(inputs));
  const got = call(dir, ['run', 'targeted', 'tests/ac1.test.js'], run);
  assert.equal(got.status, 3, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Run targeted in Build: a review session runs no ' +
    'command from the checkout.', '  $QORY_HARNESS_HOME/inputs.json has qory.review_session, ' +
    'so the session reviews the change and runs no code from it.']);
});

// The fix of run lint, run types and run build off the base, by kind.
const OFF_KIND = (kind) => `Run no ${kind} on this checkout: Verify runs the locked checks first.`;

// offProbe returns the checkout of a probe, its patch in the artifact folder, and its argv.
function offProbe() {
  const dir = lockedCheckout();
  write(dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => a + b;',
    'exports.add = (a, b) => a - b;'));
  return { dir, argv: ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/ac1.test.js'] };
}

test('run lint, run types, run build and probe: off the base, the rule runs nothing', () => {
  // Catches: a command of the change that a later round of write-acceptance-checks runs on
  // Build's commits through a kind other than targeted and locked, or through probe.
  const { dir, argv } = offProbe();
  const head = sh(dir, 'rev-parse', 'HEAD');
  const other = 'b'.repeat(40);
  const named = { name: 'write-acceptance-checks' };
  const entry = [{ path: dir, commit: head }];
  const off = branchHome({ workflow: named, branch_base: { commit: other, tree: 'c'.repeat(40) },
    start_commits: entry });
  const on = branchHome({ workflow: named, branch_base: { commit: head, tree: 'c'.repeat(40) },
    start_commits: entry });
  for (const kind of ['lint', 'types', 'build']) {
    const stopped = call(dir, ['run', kind], { env: off });
    assert.equal(stopped.status, 0, `${kind}: ${stopped.out}`);
    assert.deepEqual(stopped.lines, [OFF_KIND(kind),
      offCause(head.slice(0, 12), other.slice(0, 12)), RAN_NOTHING], kind);
    const ran = call(dir, ['run', kind, ...homeInputs(on)], { env: on });
    assert.equal(ran.status, 0, `${kind}: ${ran.out}`);
  }
  const stopped = call(dir, argv, { env: off });
  assert.equal(stopped.status, 3, stopped.out);
  assert.deepEqual(stopped.lines, [OFF_TARGETED, offCause(head.slice(0, 12),
    other.slice(0, 12)), 'Checked nothing: the rule for Build\'s commits stops probe.']);
  const probed = call(dir, argv, { env: on });
  assert.equal(probed.status, 0, probed.out + probed.err);
  assert.match(probed.lines.at(-1), /^The tests catch the planted fault: /);
});

test('run lint, run types, run build and probe: implement-plan and a session with no ' +
  'qory.workflow run as before off the base', () => {
  // Catches: a rule that stops a workflow that branch-commits.json does not list, or a
  // qory that writes no qory.workflow.
  const { dir, argv } = offProbe();
  const head = sh(dir, 'rev-parse', 'HEAD');
  const base = { commit: 'b'.repeat(40), tree: 'c'.repeat(40) };
  const entry = [{ path: dir, commit: head }];
  for (const [what, qory] of [
    ['implement-plan', { workflow: { name: 'implement-plan' }, branch_base: base,
      start_commits: entry }],
    ['no workflow', { branch_base: base, start_commits: entry }]]) {
    const env = branchHome(qory);
    for (const kind of ['lint', 'types', 'build']) {
      const got = call(dir, ['run', kind, ...homeInputs(env)], { env });
      assert.equal(got.status, 0, `${what} ${kind}: ${got.out}`);
    }
    const probed = call(dir, argv, { env });
    assert.equal(probed.status, 0, `${what}: ${probed.out}${probed.err}`);
  }
});

test('probe and run lint in a review session off the base: the review session comes first', () => {
  // Catches: the stop of the rule before the stop of a review session.
  const { dir, argv } = offProbe();
  const run = verifyRun(dir, { review: true });
  const file = path.join(run.home, 'inputs.json');
  const inputs = JSON.parse(fs.readFileSync(file, 'utf8'));
  inputs.qory.workflow = { name: 'write-acceptance-checks' };
  inputs.qory.branch_base = { commit: 'b'.repeat(40), tree: 'c'.repeat(40) };
  fs.writeFileSync(file, JSON.stringify(inputs));
  for (const [args, name] of [[argv, 'probe'], [['run', 'lint'], 'lint']]) {
    const got = call(dir, args, run);
    assert.equal(got.status, 3, got.out);
    assert.equal(got.lines[0], `Run ${name} in Build: a review session runs no command from ` +
      'the checkout.');
  }
  // A review session that only the file of --inputs marks comes first too, beside a home
  // inputs.json off the base with no review member.
  const env = branchHome({ workflow: inputs.qory.workflow, branch_base: inputs.qory.branch_base,
    start_commits: inputs.qory.start_commits });
  const given = inputsFile(inputs);
  for (const [args, name] of [[argv, 'probe'], [['run', 'lint'], 'lint']]) {
    const got = call(dir, [...args, '--inputs', given], { env });
    assert.equal(got.status, 3, got.out);
    assert.deepEqual(got.lines.slice(0, 2), [`Run ${name} in Build: a review session runs no ` +
      'command from the checkout.', '  The file of --inputs has qory.review_session, so the ' +
      'session reviews the change and runs no code from it.']);
  }
});

test('run targeted: a run with no work branch, an empty start_commits, runs its checks', () => {
  // Catches: a run with no work branch, which has no commit of Build, kept from its checks
  // as off the base.
  const dir = checkout();
  const env = branchHome({ workflow: { name: 'write-acceptance-checks' }, start_commits: [] });
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js', ...homeInputs(env)], { env });
  assert.notEqual(got.lines[0], OFF_TARGETED, got.out);
  assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/.reports/runs')), true);
});

test('run targeted: two commits for the checkout in start_commits are off the base', () => {
  const dir = checkout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  const env = branchHome({ workflow: { name: 'write-acceptance-checks' },
    branch_base: { commit: head, tree: 'c'.repeat(40) },
    start_commits: [{ path: dir, commit: head }, { path: dir, commit: 'b'.repeat(40) }] });
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js'], { env });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines, [OFF_TARGETED, offCause('unknown', head.slice(0, 12)), RAN_NOTHING]);
});

test('run targeted: an entry of start_commits counts by its real path, only when absolute', () => {
  // Catches: an entry compared by its spelling, so that a link to the checkout is off the base,
  // and a relative path that the process's folder resolves to the checkout.
  const dir = checkout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  const link = path.join(tmp, `branch-link-${files += 1}`);
  fs.symlinkSync(dir, link);
  const named = { name: 'write-acceptance-checks' };
  const base = { commit: head, tree: 'c'.repeat(40) };
  for (const [what, entry, cwd] of [['a link in start_commits', link, dir],
    ['a link as the working folder', dir, link]]) {
    const env = branchHome({ workflow: named, branch_base: base,
      start_commits: [{ path: entry, commit: head }] });
    const got = call(dir, ['run', 'targeted', 'tests/a.test.js', ...homeInputs(env)],
      { env, cwd });
    assert.equal(got.status, 0, `${what}: ${got.out}`);
  }
  const relative = path.relative(process.cwd(), dir);
  assert.equal(fs.realpathSync(relative), dir);
  const env = branchHome({ workflow: named, branch_base: base,
    start_commits: [{ path: relative, commit: head }] });
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js'], { env });
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(got.lines, [OFF_TARGETED, offCause('unknown', head.slice(0, 12)), RAN_NOTHING]);
});

// The fix of run locked in Verify when the rule applies because qory.workflow has no name.
const UNNAMED = 'Run Verify on a qory that sets qory.workflow.name: the rule for Build\'s ' +
  'commits stops run locked.';

test('run locked in Verify: a workflow off the list reads its step results off the base', () => {
  // Catches: a rule that stops Verify, which runs no check in the session; the stop of a qory
  // that writes qory.workflow with no name, under which the rule covers every workflow, with
  // the fix of Build; and that fix for a workflow that the list has.
  const dir = lockedCheckout();
  const head = sh(dir, 'rev-parse', 'HEAD');
  for (const [workflow, status, fix] of [[{ name: 'verify-implementation', judges: true }, 0],
    [{ judges: true }, 3, UNNAMED], [null, 3, UNNAMED],
    [{ name: 'write-acceptance-checks' }, 0, OFF_LOCKED]]) {
    const run = verifyRun(dir);
    const file = path.join(run.home, 'inputs.json');
    const inputs = JSON.parse(fs.readFileSync(file, 'utf8'));
    inputs.qory.workflow = workflow;
    inputs.qory.branch_base = { commit: 'b'.repeat(40), tree: 'c'.repeat(40) };
    fs.writeFileSync(file, JSON.stringify(inputs));
    stepResults(dir, run.folder);
    const got = call(dir, ['run', 'locked'], run);
    assert.equal(got.status, status, got.out + got.err);
    if (!fix) {
      assert.deepEqual(lastRecord(dir).checks.map((one) => [one.state, one.step]),
        [['green', 'ac-1-1'], ['green', 'ac-2-1']]);
    } else {
      assert.deepEqual(got.lines.slice(0, 2), [fix,
        offCause(head.slice(0, 12), 'bbbbbbbbbbbb')], JSON.stringify(workflow));
      // Another verb that the rule stops has its name in the line, not run locked.
      if (fix === UNNAMED) {
        const lint = call(dir, ['run', 'lint', '--inputs', file], run);
        assert.equal(lint.lines[0], UNNAMED.replace('run locked', 'run lint'), lint.out);
      }
    }
  }
});

test('in a run, the verbs that read the build plan stop without --inputs, but scope --plan', () => {
  // Catches: a verb that reads the build plan of the artifact folder of the session in a run,
  // where a member of the run can write it, or a file of --inputs with no folder that a member
  // wrote in a run that started with one.
  const dir = lockedCheckout();
  const line = 'Give --inputs $QORY_HARNESS_HOME/inputs.json to read the build plan the run ' +
    'started with.';
  const inRun = composed.runHome(path.join(tmp, 'start-only-run'));
  const prove = ['prove', '--base', 'a'.repeat(40), '--artifacts', '.qory/artifacts'];
  const verbs = [['scope', 'deliverable:d-1'], ['freeze', 'deliverable:d-1'], prove,
    ['run', 'targeted', 'tests/a.test.js'], ['run', 'lint'],
    ['step', 'begin', 'deliverable:d-1', 'implement-plan', 'README.md']];
  for (const argv of verbs) {
    const got = call(dir, argv, { plugin: inRun, env: { QORY_SESSION: '1' } });
    assert.equal(got.status, 3, `${argv.join(' ')}: ${got.out}`);
    assert.deepEqual(got.lines.slice(0, 2), [line, '  In a run, the build plan comes from ' +
      'qory.start_artifacts only, so no other folder counts.'], argv.join(' '));
  }
  // With the home copy as --inputs, none of them stops on it: a person's run reads the
  // artifact folder of the session.
  const withInputs = (argv, more) => {
    const at = argv[0] === 'step' ? 4 : argv.length;
    return [...argv.slice(0, at), ...more, ...argv.slice(at)];
  };
  const copy = path.join(path.dirname(path.dirname(inRun)), 'inputs.json');
  for (const argv of verbs) {
    const got = call(dir, withInputs(argv, ['--inputs', copy]), { plugin: inRun,
      env: { QORY_SESSION: '1' } });
    assert.notEqual(got.lines[0], line, `${argv.join(' ')}: ${got.out}`);
  }
  // In a run whose home copy names a start folder, a file of --inputs with none stops.
  const stored = composed.runHome(path.join(tmp, 'start-only-stored'),
    { start_artifacts: path.join(tmp, 'start-only-snapshot') });
  const forged = path.join(tmp, 'start-only-forged.json');
  fs.writeFileSync(forged, JSON.stringify({ qory: { run_id: 'run_1', harness_extensions: {},
    start_commits: [], start_artifacts: '' } }));
  for (const argv of verbs) {
    const got = call(dir, withInputs(argv, ['--inputs', forged]), { plugin: stored,
      env: { QORY_SESSION: '1' } });
    assert.equal(got.status, 3, `${argv.join(' ')}: ${got.out}`);
    assert.equal(got.lines[0], line, argv.join(' '));
    assert.match(got.lines[1], new RegExp('^ {2}qory\\.start_artifacts in ".*start-only-forged' +
      '\\.json" is empty, and the run started with a build plan\\.$'), argv.join(' '));
  }
  // scope --plan runs in the push of plan-implementation, probe in the session that writes a build
  // plan, before qory pulls it, and a session outside a run reads the artifact folder of the
  // session.
  assert.notEqual(call(dir, ['scope', '--plan'], { plugin: inRun }).lines[0], line);
  assert.notEqual(call(dir, ['probe', 'p.patch', 'targeted', 'tests/a.test.js'],
    { plugin: inRun, env: { QORY_SESSION: '1' } }).lines[0], line);
  for (const argv of verbs) {
    assert.notEqual(call(dir, argv).lines[0], line, argv.join(' '));
  }
  // demo check reads the build plan only for a scenario: with none, it stops on no --inputs.
  // In a run it pulls the demo scenarios first; the pull of this run gives a store with none.
  const pulledStore = path.join(tmp, 'start-only-pulled');
  fs.mkdirSync(pulledStore);
  fs.writeFileSync(path.join(pulledStore, 'index.json'), JSON.stringify({ artifacts: [] }));
  const pullBin = path.join(tmp, 'start-only-bin');
  fs.mkdirSync(pullBin);
  fs.writeFileSync(path.join(pullBin, 'qory'), `#!/bin/sh\necho '${pulledStore}'\n`,
    { mode: 0o755 });
  const none = call(dir, ['demo', 'check'], { plugin: inRun, env: { QORY_SESSION: '1',
    PATH: `${pullBin}:${process.env.PATH}` } });
  assert.equal(none.status, 0, none.out);
});

// ---- the commits around a merge of the base ------------------------------------------------

// commitOn commits the tree of from with files, by path, null to delete, and with parents, in
// that order, checks it out, and returns it.
function commitOn(dir, parents, from, changed = {}) {
  sh(dir, 'read-tree', '--reset', '-u', from);
  for (const [file, text] of Object.entries(changed)) {
    if (text === null) fs.rmSync(path.join(dir, file));
    else write(dir, file, text);
  }
  sh(dir, 'add', '-A');
  const made = sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit-tree',
    sh(dir, 'write-tree'), ...parents.flatMap((parent) => ['-p', parent]), '-m', 'm');
  sh(dir, 'reset', '-q', '--hard', made);
  return made;
}

// conflicted makes a checkout as qory leaves it after a merge of the base with a conflict in
// conflict.txt, as its tests do: root is the commit where the draft left the base, tip the
// head of the base, which changes base.txt and a-base.txt too, with the files of more, draft
// the head of the draft, which adds draft.txt, and start qory's merge-start commit, with the
// conflict markers.
function conflicted(more = {}) {
  const dir = checkout();
  const root = commitFiles(dir, 'root', { 'conflict.txt': 'same\n', 'base.txt': '0\n', 'a-base.txt': '0\n' });
  const tip = commitFiles(dir, 'base', { 'conflict.txt': 'main\n', 'base.txt': '1\n', 'a-base.txt': '1\n', ...more });
  const draft = commitOn(dir, [root], root, { 'draft.txt': '1\n', 'conflict.txt': 'draft\n' });
  return { dir, root, tip, draft, start: mergeStart(dir, draft, tip) };
}

// mergeStart returns the merge-start commit of draft and tip, as qory makes it.
function mergeStart(dir, draft, tip) {
  const merged = childProcess.spawnSync('git', ['-C', dir, 'merge-tree', '--write-tree', draft, tip],
    { encoding: 'utf8' });
  assert.equal(merged.status, 1, merged.stderr);
  const start = sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit-tree',
    merged.stdout.split('\n')[0], '-p', draft, '-p', tip, '-m', 'merge start');
  sh(dir, 'update-ref', 'refs/qory/merge-start', start);
  return start;
}

// merging returns the inputs.json of a session that starts at commit from, after the merge of m,
// with the commits of listed in qory.unfinished_merge_commits.
const merging = (m, from, listed = [], more = {}) => inputsFile({ qory: {
  harness_extensions: {}, start_commits: [{ path: m.dir, commit: from }], merge_start: m.start,
  ...(listed.length ? { unfinished_merge_commits: listed } : {}), ...more } });

// outsideOf returns the paths of the commits that scope finds outside the Files of the plan: no
// file of conflicted is inside.
function outsideOf(dir, inputs) {
  const got = call(dir, ['scope', '--plan', '--inputs', inputs]);
  const paths = got.lines.map((line) => /^Take "(.*)" out of the commits/.exec(line))
    .filter(Boolean).map((found) => found[1]).sort();
  assert.equal(got.status, paths.length ? 1 : 0, got.out + got.err);
  return paths;
}

const BASE_PATHS = ['a-base.txt', 'base.txt', 'conflict.txt'];
const ALL_PATHS = ['a-base.txt', 'base.txt', 'conflict.txt', 'draft.txt'];

test('merge_start: the merge of the draft and the base counts from it, and a moved ref counts for nothing', () => {
  const m = conflicted();
  const merged = commitOn(m.dir, [m.draft, m.tip], m.start, { 'conflict.txt': 'both\n' });
  sh(m.dir, 'update-ref', 'refs/qory/merge-start', merged);
  assert.deepEqual(outsideOf(m.dir, merging(m, m.draft)), ['conflict.txt']);
  // A merge that keeps none of the base takes the changes of the base back out.
  commitOn(m.dir, [m.draft, m.tip], m.draft);
  assert.deepEqual(outsideOf(m.dir, merging(m, m.draft)), BASE_PATHS);
  // Without merge_start, the merge counts from each parent, and the base's commits count.
  commitOn(m.dir, [m.draft, m.tip], m.start, { 'conflict.txt': 'both\n' });
  assert.deepEqual(outsideOf(m.dir, started(m.dir, m.draft)), ALL_PATHS);
});

test('merge_start: a commit of an unfinished merge on the draft counts from it, and one that qory does not list from its parent', () => {
  const m = conflicted();
  const kept = commitOn(m.dir, [m.draft], m.start);
  assert.deepEqual(outsideOf(m.dir, merging(m, m.draft, [kept])), []);
  assert.deepEqual(outsideOf(m.dir, merging(m, m.draft)), BASE_PATHS);
  const edited = commitOn(m.dir, [m.draft], m.start, { 'conflict.txt': 'edit\n' });
  assert.deepEqual(outsideOf(m.dir, merging(m, m.draft, [edited])), ['conflict.txt']);
});

test('merge_start: the merge after an unfinished one counts from the unfinished commit', () => {
  const m = conflicted();
  const kept = commitOn(m.dir, [m.draft], m.start, { 'z.txt': 'z\n' });
  // The session resolves conflict.txt alone: not draft.txt, which the draft had before the run,
  // nor z.txt of the session before it.
  commitOn(m.dir, [kept, m.tip], kept, { 'conflict.txt': 'both\n' });
  assert.deepEqual(outsideOf(m.dir, merging(m, kept, [kept])), ['conflict.txt']);
  assert.deepEqual(outsideOf(m.dir, merging(m, m.draft, [kept])), ['conflict.txt', 'z.txt']);
  // The tree of the unfinished commit changes nothing, and the draft's tree takes the base out.
  commitOn(m.dir, [kept, m.tip], kept);
  assert.deepEqual(outsideOf(m.dir, merging(m, kept, [kept])), []);
  commitOn(m.dir, [kept, m.tip], m.draft);
  assert.deepEqual(outsideOf(m.dir, merging(m, kept, [kept])), [...BASE_PATHS, 'z.txt']);
});

test('merge_start: a file that one unfinished commit adds and the next deletes counts', () => {
  const m = conflicted();
  const first = commitOn(m.dir, [m.draft], m.start, { 'z.txt': 'z\n' });
  const second = commitOn(m.dir, [first], m.start);
  assert.deepEqual(outsideOf(m.dir, merging(m, first, [first, second])), ['z.txt']);
  commitOn(m.dir, [second, m.tip], second, { 'conflict.txt': 'both\n' });
  assert.deepEqual(outsideOf(m.dir, merging(m, second, [first, second])), ['conflict.txt']);
  assert.deepEqual(outsideOf(m.dir, merging(m, m.draft, [first, second])), ['conflict.txt', 'z.txt']);
});

test('merge_start: any other merge of the base counts from every parent', () => {
  const m = conflicted();
  // The base first, with a resolution, and with the draft's tree, which keeps none of the base.
  commitOn(m.dir, [m.tip, m.draft], m.start, { 'conflict.txt': 'both\n' });
  assert.deepEqual(outsideOf(m.dir, merging(m, m.draft)), ALL_PATHS);
  commitOn(m.dir, [m.tip, m.draft], m.draft);
  assert.deepEqual(outsideOf(m.dir, merging(m, m.draft)), ALL_PATHS);
  // The base first, on an unfinished commit, with the base's tree: a-z.txt goes.
  const kept = commitOn(m.dir, [m.draft], m.start, { 'a-z.txt': 'z\n' });
  commitOn(m.dir, [m.tip, kept], m.tip);
  assert.deepEqual(outsideOf(m.dir, merging(m, kept, [kept])), ['a-z.txt', 'conflict.txt', 'draft.txt']);
  // A third parent.
  const side = commitOn(m.dir, [m.draft], m.draft);
  commitOn(m.dir, [m.draft, m.tip, side], m.start);
  assert.deepEqual(outsideOf(m.dir, merging(m, side)), ALL_PATHS);
  // The session's commit on the draft, then its merge of the base.
  const own = commitOn(m.dir, [m.draft], m.draft, { 'p.txt': 'p\n' });
  commitOn(m.dir, [own, m.tip], m.start, { 'p.txt': 'p\n', 'conflict.txt': 'both\n' });
  for (const from of [m.draft, own]) {
    assert.deepEqual(outsideOf(m.dir, merging(m, from)), [...ALL_PATHS, 'p.txt']);
  }
});

test('merge_start: the .qory files that qory gives the commits of an unfinished merge count nothing', () => {
  // The base changes, adds and removes a file under .qory. qory gives the unfinished commit the
  // .qory of the draft, and the merge that finishes it that of the merge-start commit.
  const dir = checkout();
  sh(dir, 'config', 'core.excludesFile', '/dev/null');
  const add = (file) => sh(dir, 'add', '-f', file);
  const root = commitFiles(dir, 'root', { 'conflict.txt': 'same\n' });
  const QORY = ['.qory/a.md', '.qory/b.md', '.qory/c.md'];
  // on makes a commit of the tree of from, with the .qory of qory and the files of changed.
  const on = (parents, from, qory, changed = {}) => {
    sh(dir, 'read-tree', '--reset', '-u', from);
    for (const file of QORY) {
      if (qory[file] === undefined) {
        sh(dir, 'update-index', '--force-remove', file);
        fs.rmSync(path.join(dir, file), { force: true });
      } else {
        write(dir, file, qory[file]);
        add(file);
      }
    }
    for (const [file, text] of Object.entries(changed)) {
      write(dir, file, text);
      add(file);
    }
    const made = sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit-tree',
      sh(dir, 'write-tree'), ...parents.flatMap((one) => ['-p', one]), '-m', 'm');
    sh(dir, 'reset', '-q', '--hard', made);
    return made;
  };
  const ours = { '.qory/a.md': '0\n', '.qory/b.md': '0\n' };
  const theirs = { '.qory/a.md': '1\n', '.qory/c.md': '1\n' };
  const first = on([root], root, ours);
  const tip = on([first], first, theirs, { 'conflict.txt': 'main\n' });
  const draft = on([first], first, ours, { 'conflict.txt': 'draft\n' });
  const m = { dir, draft, tip, start: mergeStart(dir, draft, tip) };
  const kept = on([draft], m.start, ours);
  assert.deepEqual(outsideOf(dir, merging(m, draft, [kept])), []);
  const merged = on([kept, tip], kept, theirs, { 'conflict.txt': 'both\n' });
  assert.deepEqual(outsideOf(dir, merging(m, kept, [kept])), ['conflict.txt']);
  assert.deepEqual(outsideOf(dir, merging(m, draft, [kept])), ['conflict.txt']);
  // A change of the run under .qory counts: in each of the two commits, and after them.
  const changed = { ...theirs, '.qory/a.md': '2\n' };
  on([kept, tip], kept, changed, { 'conflict.txt': 'both\n' });
  assert.deepEqual(outsideOf(dir, merging(m, kept, [kept])), ['.qory/a.md', 'conflict.txt']);
  on([merged], merged, changed);
  assert.deepEqual(outsideOf(dir, merging(m, kept, [kept])), ['.qory/a.md', 'conflict.txt']);
  const edited = on([draft], m.start, { ...ours, '.qory/c.md': '2\n' });
  assert.deepEqual(outsideOf(dir, merging(m, draft, [edited])), ['.qory/c.md']);
  // Another commit counts from its parent.
  on([draft], m.start, theirs);
  assert.deepEqual(outsideOf(dir, merging(m, draft)), [...QORY, 'conflict.txt']);
});

test('merge_start: the scan for keys reads the merge from it, and no commit of the base', () => {
  const m = conflicted({ 'lib/key.js': `exports.k = '${TOKEN}';\n` });
  const inputs = merging(m, m.draft);
  const kept = commitOn(m.dir, [m.draft], m.start);
  commitOn(m.dir, [m.draft, m.tip], m.start, { 'conflict.txt': 'draft\n' });
  for (const at of [kept, sh(m.dir, 'rev-parse', 'HEAD')]) {
    sh(m.dir, 'reset', '-q', '--hard', at);
    const clear = call(m.dir, ['scope', '--plan', '--inputs', at === kept ? merging(m, m.draft, [kept]) : inputs]);
    assert.doesNotMatch(clear.out, /a key/, clear.out);
    assert.match(clear.out, /1 commit with no key|Scanned 1 commit since [0-9a-f]{12} for keys: 0 findings/, clear.out);
  }
  // A key that the resolution writes is a finding.
  const merged = commitOn(m.dir, [m.draft, m.tip], m.start, { 'conflict.txt': `${TOKEN}\n` });
  const found = call(m.dir, ['scope', '--plan', '--inputs', inputs]);
  assert.ok(found.lines.some((line) => line === `Rewrite commit ${merged.slice(0, 12)} without a ` +
    'key in "conflict.txt", line 1.'), found.out);
});

test('merge_start: the commits of the base count nothing toward the 500 of the scan for keys', () => {
  const m = conflicted();
  const stream = Array.from({ length: 501 }, (_, at) => 'commit refs/heads/long\n' +
    `committer t <t@example.com> ${at} +0000\ndata 2\nc\n${at ? '' : `from ${m.tip}\n`}\n`).join('');
  const imported = childProcess.spawnSync('git', ['-C', m.dir, 'fast-import', '--quiet'], { input: stream });
  assert.equal(imported.status, 0, String(imported.stderr));
  const long = { ...m, tip: sh(m.dir, 'rev-parse', 'refs/heads/long') };
  long.start = mergeStart(m.dir, m.draft, long.tip);
  commitOn(m.dir, [m.draft, long.tip], long.start, { 'conflict.txt': 'main\n', 'lib/x.js': 'x\n' });
  const got = call(m.dir, ['scope', '--plan', '--inputs', merging(long, m.draft)]);
  assert.ok(got.lines.some((line) => /^Scanned 1 commit since [0-9a-f]{12} for keys: 0 findings\.$/.test(line)), got.out);
});

test('merge_start: freeze checks the commits by the same rule', () => {
  const m = conflicted({ 'lib/key.js': `exports.k = '${TOKEN}';\n` });
  commitOn(m.dir, [m.draft, m.tip], m.start, { 'conflict.txt': null });
  const inputs = merging(m, m.draft);
  const got = call(m.dir, ['freeze', 'deliverable:d-1', '--inputs', inputs]);
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines[0], /^Take "conflict\.txt" out of the commits since the base/);
  assert.doesNotMatch(got.out, /base\.txt|a key/);
});

// changedOf returns the paths that scope finds changed, in no commit, and outside the Files of
// the plan.
function changedOf(dir, inputs, verb = 'scope') {
  const got = call(dir, [verb, '--plan', '--inputs', inputs]);
  const paths = got.lines.map((line) => /^Undo the change to "(.*)": it is/.exec(line))
    .filter(Boolean).map((found) => found[1]).sort();
  assert.equal(got.status, paths.length ? 1 : 0, got.out + got.err);
  return paths;
}

// begun makes the checkout of m as qory leaves it for the session: the merge of the base in
// progress on commit, with the file with conflicts as the merge-start commit has it.
function begun(m, commit = m.draft) {
  sh(m.dir, 'reset', '-q', '--hard', commit);
  childProcess.spawnSync('git', ['-C', m.dir, '-c', 'user.name=t', '-c',
    'user.email=t@example.com', 'merge', '-q', '--no-ff', m.tip]);
  assert.equal(sh(m.dir, 'rev-parse', 'MERGE_HEAD'), m.tip);
  write(m.dir, 'conflict.txt', `${sh(m.dir, 'show', `${m.start}:conflict.txt`)}\n`);
}

test('merge_start: while the merge is in progress, scope reads its resolution alone', () => {
  const m = conflicted({ 'new-base.txt': 'n\n' });
  begun(m);
  const inputs = merging(m, m.draft);
  assert.deepEqual(changedOf(m.dir, inputs), []);
  // The resolution, a change of a file of the base and of no conflict, a file of the base put
  // back, and a new file.
  write(m.dir, 'conflict.txt', 'both\n');
  assert.deepEqual(changedOf(m.dir, inputs), ['conflict.txt']);
  write(m.dir, 'base.txt', '2\n');
  write(m.dir, 'a-base.txt', '0\n');
  write(m.dir, 'z.txt', 'z\n');
  assert.deepEqual(changedOf(m.dir, inputs), ['a-base.txt', 'base.txt', 'conflict.txt', 'z.txt']);
  // Each file of the base counts for freeze, with no merge_start, and with another commit in
  // MERGE_HEAD.
  assert.ok(changedOf(m.dir, inputs, 'freeze').includes('new-base.txt'));
  assert.ok(changedOf(m.dir, merging({ ...m, start: undefined }, m.draft))
    .includes('new-base.txt'));
  fs.writeFileSync(path.join(m.dir, '.git/MERGE_HEAD'), `${m.root}\n`);
  assert.ok(changedOf(m.dir, inputs).includes('new-base.txt'));
});

test('merge_start: a merge in progress on an unfinished commit counts from that commit', () => {
  const m = conflicted();
  const kept = commitOn(m.dir, [m.draft], m.start);
  // As qory leaves it: the commit has the base's files, and the index no conflict.
  fs.writeFileSync(path.join(m.dir, '.git/MERGE_HEAD'), `${m.tip}\n`);
  const inputs = merging(m, kept, [kept]);
  assert.deepEqual(changedOf(m.dir, inputs), []);
  write(m.dir, 'conflict.txt', 'both\n');
  assert.deepEqual(changedOf(m.dir, inputs), ['conflict.txt']);
});

test('merge_start: a bad member exits 3, and a checkout without the commit counts as with no merge_start', () => {
  const m = conflicted();
  commitOn(m.dir, [m.draft, m.tip], m.start, { 'conflict.txt': 'both\n' });
  for (const [bad, member] of [[{ merge_start: 'main' }, 'merge_start'], [{ merge_start: 1 }, 'merge_start'],
    [{ unfinished_merge_commits: m.start }, 'unfinished_merge_commits'],
    [{ unfinished_merge_commits: [m.start.slice(0, 12)] }, 'unfinished_merge_commits']]) {
    const got = call(m.dir, ['scope', '--plan', '--inputs', merging(m, m.draft, [], bad)]);
    assert.equal(got.status, 3, got.out);
    assert.equal(got.lines[0], 'Give --inputs the inputs.json that qory wrote for the run.');
    assert.ok(got.lines[1].startsWith(`  qory.${member} in inputs.json `), got.lines[1]);
  }
  assert.deepEqual(outsideOf(m.dir, merging({ ...m, start: 'f'.repeat(40) }, m.draft)), ALL_PATHS);
});

test('run: while a merge of the base is in progress, --start runs on the commit before it, and a folder with no targeted command runs the test command', () => {
  // Catches: --start on qory's merge-start commit, which has the conflict markers, or on the
  // base of an earlier step, and a merge with no test in a folder that the build plan has no
  // targeted command for, or no section, as for a named change request.
  const commands = { build: 'test "$(cat conflict.txt)" = draft',
    test: 'test "$(cat conflict.txt)" = draft' };
  const started = (m) => new RegExp(`^Ran \\w+ on the start commit ${m.draft.slice(0, 12)}: green`);
  const top = conflicted();
  write(top.dir, '.git/MERGE_HEAD', `${top.tip}\n`);
  write(top.dir, 'conflict.txt', 'main\n');
  write(top.dir, 'src/a.js', 'exports.add = () => 0;\n');
  ledgerAt(top.dir, top.root);
  const inputs = merging(top, top.draft, [], { commands });
  for (const argv of [['build'], ['targeted', 'tests/a.test.js']]) {
    const at = (...more) => call(top.dir, ['run', ...argv, '--inputs', inputs, ...more]);
    assert.match(at().lines.at(-1), /: red/, argv[0]);
    const before = at('--start');
    assert.equal(before.status, 0, before.out);
    assert.match(before.lines.at(-1), started(top), argv[0]);
  }
  assert.deepEqual(startCopies(), []);

  for (const [plan, why, track] of [[FOLDER_PLAN([]), 'source'], [FOLDER_PLAN([NO_FILE]), 'source'],
    [PLAN(), 'named'], [PLAN(), 'named', 'fast-track']]) {
    const m = conflicted();
    const run = inFolder(m.dir, plan);
    if (track) approvedProposal(run.snapshot, proposalText(FAST_TRACK, COMMAND_ROWS));
    const made = run.inputs({ harness_extensions: {}, merge_start: m.start, commands, why });
    if (track) {
      const data = JSON.parse(fs.readFileSync(made, 'utf8'));
      fs.writeFileSync(made, JSON.stringify({ ...data, track }));
    }
    const inR2 = (...argv) => call(run.dir, ['run', ...argv, '--inputs', made, '--folder', 'r-2']);
    const targeted = (...more) => inR2('targeted', ...more);
    // With no merge in progress, the folder needs a targeted command, as in Build.
    assert.notEqual(targeted().status, 0);
    if (why === 'named') assert.equal(inR2('build').status, 3);
    write(run.folder, '.git/MERGE_HEAD', `${m.tip}\n`);
    assert.match(inR2('build').lines.at(-1), /^Ran build on [0-9a-f]{12}: green\.$/);
    const green = targeted();
    assert.match(green.lines.at(-1), /^Ran targeted on [0-9a-f]{12}: green\.$/, green.out);
    write(run.folder, 'conflict.txt', 'main\n');
    assert.match(targeted().lines.at(-1), /: red\.$/);
    assert.match(targeted('--start').lines.at(-1), started(m));
    assert.match(inR2('build').lines.at(-1), /: red\.$/);
    assert.match(inR2('build', '--start').lines.at(-1), started(m));
  }
});

test('run targeted: in fix-failed-checks, a folder with no targeted command runs the test command', () => {
  // Catches: a fix that stops the run because no test could run, although the project has a test
  // command, for a build plan with no targeted command, or with no section for a named change
  // request.
  const commands = { build: 'true', test: 'test "$(cat src/b.js)" = fixed' };
  for (const [plan, name] of [[PLAN({ targeted: NO_FILE }), null], [PLAN(), 'r-2'],
    [FOLDER_PLAN([NO_FILE]), 'r-2']]) {
    const run = name ? inFolder(checkout(null), plan) : { dir: checkout(plan) };
    const top = name ? run.folder : run.dir;
    commitFiles(top, 'red', { 'src/b.js': 'red\n' });
    const entry = { name: 'r-2', folder: '.qory/change-requests/r-2', why: 'named', commands,
      harness_extensions: {} };
    const ranIn = (workflow, ...argv) => {
      const { env, home } = inRun(JSON.stringify({ qory: { run_id: 'run_1', harness_extensions: {},
        workflow: { name: workflow }, start_artifacts: run.snapshot || snapshot(run.dir), commands,
        start_commits: [run.dir, top].map((one) => ({ path: one, commit: sh(one, 'rev-parse', 'HEAD') })),
        change_requests: name ? [{ name: 'r-1', folder: '.', why: 'source' }, entry] : [] } }));
      return call(run.dir, ['run', ...argv, '--inputs', path.join(home, 'inputs.json'),
        ...(name ? ['--folder', name] : [])], { env });
    };
    write(top, 'src/b.js', 'fixed\n');
    const green = ranIn('fix-failed-checks', 'targeted');
    assert.match(green.lines.at(-1), /^Ran targeted on [0-9a-f]{12} with uncommitted changes: green\.$/,
      green.out + green.err);
    assert.match(ranIn('fix-failed-checks', 'targeted', '--start').lines.at(-1),
      /^Ran targeted on the start commit [0-9a-f]{12}: red\.$/);
    assert.match(ranIn('fix-failed-checks', 'build').lines.at(-1), /: green\.$/);
    // In Build, the build plan still needs a targeted command.
    assert.notEqual(ranIn('implement-plan', 'targeted').status, 0);
  }
});

test('merge_start: each folder of a run has the members of its entry of qory.change_requests', () => {
  const git = require(path.join(SKILL, 'lib/git.cjs'));
  const { readStart } = require(path.join(SKILL, 'lib/start.cjs'))({ ...CORE,
    quote: JSON.stringify });
  const env = bound({ ...ENV });
  const top = conflicted();
  const second = conflicted({ 'src/second.js': '1\n' });
  const kept = commitOn(second.dir, [second.draft], second.start, { 'z.txt': 'z\n' });
  commitOn(second.dir, [kept, second.tip], kept, { 'conflict.txt': 'both\n' });
  commitOn(top.dir, [top.draft, top.tip], top.start, { 'conflict.txt': 'both\n', 'y.txt': 'y\n' });
  assert.notEqual(top.start, second.start);
  const base = { commit: second.tip, tree: sh(second.dir, 'rev-parse', `${second.tip}^{tree}`) };
  const entry = (name, folder, more) => ({ name, folder, collection: 'acme/shop', ref: '1', why: 'w', write_path: 'x', ...more });
  const inputs = merging(top, top.draft, [], { change_requests: [
    entry('r-1', '.', { merge_start: top.start }),
    entry('r-2', '.qory/change-requests/r-2', { merge_start: second.start,
      unfinished_merge_commits: [kept], branch_base: base }),
    entry('r-3', '.qory/change-requests/r-3', {})] });
  const read = (folder) => readStart(top.dir, inputs, env, undefined, undefined, folder);
  const paths = (m, from, start) => git.changedSince(CORE.Missing, m.dir, env, from,
    git.head(m.dir, env), undefined, git.baseMerge(m.dir, env, start.merge)).sort();
  assert.deepEqual(paths(top, top.draft, read('.')), ['conflict.txt', 'y.txt']);
  assert.deepEqual(readStart(top.dir, inputs, env), read('.'));
  const other = read('.qory/change-requests/r-2');
  assert.deepEqual(other.branchBase, base);
  assert.deepEqual(paths(second, second.draft, other), ['conflict.txt', 'z.txt']);
  assert.deepEqual(paths(second, kept, other), ['conflict.txt']);
  // A folder whose entry lacks the members, or with no entry, takes none of the top-level ones.
  for (const folder of ['.qory/change-requests/r-3', '.qory/change-requests/r-4']) {
    assert.deepEqual([read(folder).merge, read(folder).branchBase], [null, null]);
  }
});

// Catches the docs of the merge members that still give the working folder's for every verb.
test('the docs say which verbs read the merge members of a folder\'s entry', () => {
  const docs = fs.readFileSync(path.join(__dirname, '../modules/software-factory/docs/' +
    'check-runners.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(docs.includes('With `--folder <name>`, `scope`, `freeze`, `revert-attempt` and, ' +
    'for its skipped tests, `run targeted` read those of that folder\'s entry, and so ' +
    'does the proof of the fast track; without it, they ' +
    'read those of the working folder.'));
  assert.ok(!docs.includes('Known limit: each verb reads those of the working folder.'));
});

// ---- a folder of the run other than the working folder -------------------------------------

// FOLDER_PLAN is PLAN of commands with d-2 in the folder r-2 of the run, and d-1 in the working
// folder, and the section ## Commands in r-2 with rows, by default the rows of PLAN().
const FOLDER_PLAN = (rows, commands) => {
  const plan = PLAN(commands).replace('`qory.yaml`, `hooks/` | `tests/a.test.js`',
    '`r-2: src/b.js` | none');
  const table = rows ? ['| Kind | Command | Test files | Result file | Result format | Rerun | Source |',
    '|---|---|---|---|---|---|---|', ...rows, ''].join('\n') : PLAN().split('## Commands\n\n')[1];
  return `${plan}\n## Commands in r-2\n\n${table}`;
};

// inFolder makes a working folder with plan and moves the checkout from below it as the
// folder of name, r-2 by default, as qory makes it for a session. It returns { dir, folder,
// snapshot, inputs }: inputs(entry, at) writes the inputs.json of the session, where the folder
// starts at at, its HEAD by default, and its entry of qory.change_requests has the members of
// entry only.
function inFolder(from = checkout(null), plan = FOLDER_PLAN(), name = 'r-2') {
  const dir = checkout(plan);
  const folder = path.join(dir, `.qory/change-requests/${name}`);
  fs.mkdirSync(path.dirname(folder), { recursive: true });
  fs.renameSync(from, folder);
  const head = sh(dir, 'rev-parse', 'HEAD');
  const start = sh(folder, 'rev-parse', 'HEAD');
  const made = { dir, folder, snapshot: snapshot(dir) };
  made.inputs = (entry = {}, at = start, where = folder) => inputsFile({ qory: {
    harness_extensions: {}, start_artifacts: made.snapshot,
    start_commits: [{ path: dir, commit: head }, { path: where, commit: at }],
    change_requests: [{ name: 'r-1', folder: '.', why: 'source' },
      { name, folder: `.qory/change-requests/${name}`, why: 'source', ...entry }] } });
  return made;
}

test('run targeted: in a run, the home copy gives the base of the skipped tests, not the file of --inputs', () => {
  // Catches: a file of --inputs with branch_base set to HEAD, by which a skip of the work is old.
  const repo = skipRepo({ 'a.js': ['skip one'], 'b.js': ['pass two'] }, { 'b.js': ['skip two'] });
  const { dir, start } = repo;
  const own = noLedger(repo, { branch_base: branchBase(dir, sh(dir, 'rev-parse', 'HEAD')) });
  const homeOf = (members) => inRun(JSON.stringify({ qory: { run_id: 'run_1', harness_extensions: {},
    start_artifacts: '', ...members } })).env;
  const env = homeOf({ branch_base: branchBase(dir, start) });
  const run = (name, home) => repo.run([`tests/${name}`], { inputs: own, env: home });
  const red = (got) => assert.deepEqual([got.status, got.lines[0]], [1, 'Remove the skip from the ' +
    'skipped test, or end the step as failed.'], got.out);
  // With no step, as in resolve-conflicts and fix-failed-checks.
  const old = run('a.js', env);
  assert.equal(old.status, 0, old.out);
  assert.equal(lastRecord(dir).start_skips[0].commit, start);
  red(run('b.js', env));
  // A home copy with no base, or with a bad one, gives none, and the call still answers.
  for (const members of [{}, { branch_base: 'main' }]) red(run('a.js', homeOf(members)));
  // With a step, the start commit of the build ledger still counts.
  ledgerAt(dir, start);
  red(run('b.js', env));
  assert.equal(run('a.js', homeOf({ branch_base: 'main' })).status, 0);
});

test('run targeted --folder: in a run, the skipped tests compare with the base of the folder\'s entry in the home copy', () => {
  const repo = skipRepo({ 'a.js': ['skip one'], 'b.js': ['pass two'] }, { 'b.js': ['skip two'] });
  const base = branchBase(repo.dir, repo.start);
  const run = inFolder(repo.dir, FOLDER_PLAN(['| targeted | `node tool/marks.js` | `**` | ' +
    '`out/junit.xml` | junit | none | repository: `package.json` |']));
  const inputs = run.inputs({ harness_extensions: {} });
  const { qory } = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  const targeted = (name, top, entry) => {
    const home = inRun(JSON.stringify({ qory: { ...qory, run_id: 'run_1', ...top, change_requests:
      qory.change_requests.map((one) => (one.name === 'r-2' ? { ...one, ...entry } : one)) } }));
    return call(run.dir, ['run', 'targeted', `tests/${name}`, '--inputs', inputs, '--folder', 'r-2'],
      { env: { ...home.env, FAKE_RAN: path.join(home.home, 'ran') } });
  };
  const old = targeted('a.js', {}, { branch_base: base });
  assert.equal(old.status, 0, old.out);
  const red = (got) => assert.deepEqual([got.status, got.lines[0]], [1, 'Remove the skip from the ' +
    'skipped test, or end the step as failed.'], got.out);
  red(targeted('b.js', {}, { branch_base: base }));
  // The base of the working folder is none of the folder's.
  red(targeted('a.js', { branch_base: base }, {}));
});

test('scope and freeze --folder: the Files of the folder judge its checkout, not those of the working folder', () => {
  const run = inFolder();
  const inputs = run.inputs();
  const start = sh(run.folder, 'rev-parse', 'HEAD');
  const head = sh(run.dir, 'rev-parse', 'HEAD');
  const inR2 = (verb, step) => call(run.dir, [verb, step, '--inputs', inputs, '--folder', 'r-2']);
  write(run.folder, 'src/b.js', 'b\n');
  const passed = inR2('scope', 'deliverable:d-2');
  assert.equal(passed.status, 0, passed.out);
  assert.deepEqual(passed.lines, ['Passed: 1 changed path in the files of d-2, 0 commits with no key.']);
  // src/a.js is in the Files of d-1, a row of the working folder: in r-2 it is outside.
  write(run.folder, 'src/a.js', 'exports.add = () => 0;\n');
  const outside = inR2('scope', 'deliverable:d-2');
  assert.equal(outside.status, 0, outside.out);
  assert.equal(outside.lines[0], 'Undo the change to "src/a.js", or end the step as failed: it is outside the scope.');
  // A step with no row in the folder has an empty scope there.
  const none = inR2('scope', 'deliverable:d-1');
  assert.equal(none.status, 0, none.out);
  assert.ok(none.lines.includes('  The scope is the files of d-1: build plan version 1 lists none in this folder.'), none.out);
  sh(run.folder, 'checkout', '-q', '--', 'src/a.js');
  const frozen = inR2('freeze', 'deliverable:d-2');
  assert.equal(frozen.status, 0, frozen.out);
  assert.equal(sh(run.folder, 'rev-parse', 'HEAD^'), start);
  assert.equal(sh(run.folder, 'log', '-1', '--format=%s'), 'deliverable:d-2: Change the settings.');
  assert.equal(sh(run.dir, 'rev-parse', 'HEAD'), head);
  // A commit of the folder outside its Files is red, and the working folder keeps its own scope.
  commitFiles(run.folder, 'outside', { 'src/a.js': 'exports.add = () => 1;\n' });
  const committed = call(run.dir, ['scope', '--plan', '--inputs', inputs, '--folder', 'r-2']);
  assert.equal(committed.status, 1, committed.out);
  assert.match(committed.lines[0], /^Take "src\/a\.js" out of the commits since the base: it is outside the scope\.$/);
  const working = call(run.dir, ['scope', '--plan', '--inputs', inputs]);
  assert.equal(working.status, 0, working.out);
  assert.deepEqual(working.lines, ['Passed: 0 changed paths in the files of the build plan, 0 commits with no key.']);
});

test('scope --folder: the merge members of the folder\'s entry count, not those of the working folder', () => {
  const m = conflicted();
  commitOn(m.dir, [m.draft, m.tip], m.start, { 'conflict.txt': 'both\n' });
  const run = inFolder(m.dir);
  const outside = (inputs) => {
    const got = call(run.dir, ['scope', '--plan', '--inputs', inputs, '--folder', 'r-2']);
    return got.lines.map((line) => /^Take "(.*)" out of the commits/.exec(line))
      .filter(Boolean).map((found) => found[1]).sort();
  };
  assert.deepEqual(outside(run.inputs({ merge_start: m.start }, m.draft)), ['conflict.txt']);
  assert.deepEqual(outside(run.inputs({}, m.draft)), ALL_PATHS);
});

// Catches a folder that the source and a named change request both list, whose --plan scope
// then takes the conflicts of the merge as the folder of a named change request does.
test('scope --folder: a folder of the source that a named request lists too keeps its scope',
  () => {
  const m = conflicted();
  commitOn(m.dir, [m.draft, m.tip], m.start, { 'conflict.txt': 'both\n' });
  const run = inFolder(m.dir);
  const outside = (whys) => {
    const { qory } = JSON.parse(fs.readFileSync(run.inputs({ merge_start: m.start }, m.draft),
      'utf8'));
    const entry = qory.change_requests[1];
    qory.change_requests = [qory.change_requests[0], ...whys.map((why) => ({ ...entry, why }))];
    const got = call(run.dir, ['scope', '--plan', '--inputs', inputsFile({ qory }), '--folder',
      'r-2']);
    return got.lines.map((line) => /^Take "(.*)" out of the commits/.exec(line))
      .filter(Boolean).map((found) => found[1]).sort();
  };
  assert.deepEqual(outside(['named']), []);
  assert.deepEqual(outside(['source']), ['conflict.txt']);
  assert.deepEqual(outside(['source', 'named']), ['conflict.txt']);
  assert.deepEqual(outside(['named', 'source']), ['conflict.txt']);
});

test('scope --folder: wrong arguments exit 2, and a name or a checkout that the run lacks exits 3', () => {
  const run = inFolder();
  const inputs = run.inputs();
  for (const [argv, line] of [[['--folder', 'r-2'], 'Give --folder with --inputs <path>.'],
    [['--inputs', inputs, '--folder', 'R_2'], 'Give --folder once, with the name of a folder of the run.'],
    [['--inputs', inputs, '--folder', 'r-2', '--folder', 'r-2'], 'Give --folder once, with the name of a folder of the run.']]) {
    const got = call(run.dir, ['scope', '--plan', ...argv]);
    assert.equal(got.status, 2, `${argv.join(' ')}: ${got.out}`);
    assert.equal(got.err.split('\n')[0], line);
  }
  const unknown = call(run.dir, ['freeze', 'deliverable:d-2', '--inputs', inputs, '--folder', 'r-9']);
  assert.equal(unknown.status, 3, unknown.out);
  assert.deepEqual(unknown.lines.slice(0, 2), ['Give --folder the name of a folder of the run, then run freeze again.',
    '  qory.change_requests in inputs.json lists no folder r-9.']);
  // With the checkout of the folder gone, the session stops: it never checks the working folder
  // against the Files of r-2.
  write(run.dir, 'src/b.js', 'b\n');
  fs.renameSync(run.folder, `${run.folder}-gone`);
  for (const verb of ['scope', 'freeze']) {
    const gone = call(run.dir, [verb, 'deliverable:d-2', '--inputs', inputs, '--folder', 'r-2']);
    assert.equal(gone.status, 3, gone.out);
    assert.deepEqual(gone.lines.slice(0, 2), ['Start the run again from the work item.',
      '  .qory/change-requests/r-2 is not the top folder of a git checkout.']);
  }
  assert.equal(sh(run.dir, 'status', '--porcelain'), '?? src/b.js');
});

test('scope --folder: qory\'s check of the folder runs in a clone of it, with the Files of the folder', () => {
  const run = inFolder();
  const start = sh(run.folder, 'rev-parse', 'HEAD');
  commitFiles(run.folder, 'b', { 'src/b.js': 'b\n' });
  // As qory copies the inputs.json for the check: the start commit of the folder has the path
  // of the clone.
  const check = () => {
    const copy = clean(run.folder);
    return call(copy, ['scope', '--plan', '--inputs', run.inputs({}, start, copy), '--folder',
      'r-2', '--base', start, '--artifacts', run.snapshot]);
  };
  const passed = check();
  assert.equal(passed.status, 0, passed.out);
  assert.deepEqual(passed.lines, ['Passed: 1 changed path in the files of the build plan, 1 commit with no key.']);
  commitFiles(run.folder, 'a', { 'src/a.js': 'exports.add = () => 0;\n' });
  const refused = check();
  assert.equal(refused.status, 1, refused.out);
  assert.match(refused.lines[0], /^Take "src\/a\.js" out of the commits since the base: it is outside the scope\.$/);
});

// attemptedInFolder returns the checkout of attempted, whose commit after the branch cut is
// the change request of the person, with an attempt of the fast track committed on it that adds
// src/extra.js, a file of no commit of the change request, in the folder r-2 of a run: { run,
// cut, person, at, inputs }, the commits of the branch cut, of the person and of the attempt,
// and the inputs.json of the run, whose entry of r-2 has the branch cut as branch_base.
function attemptedInFolder(plan) {
  const att = attempted();
  const person = att.head;
  const at = commitFiles(att.dir, 'the attempt', { 'src/extra.js': 'exports.e = 1;\n' });
  const run = inFolder(att.dir, plan);
  const tree = sh(run.folder, 'rev-parse', `${att.start}^{tree}`);
  const inputs = run.inputs({ branch_base: { commit: att.start, tree } });
  return { run, cut: att.start, person, at, inputs };
}

// Catches a revert of another folder to its branch cut, which takes back the commits of the
// person's change request, a revert of a folder where the attempt has no row or is still where
// it began, and a folder whose first commit of the attempt is that of the fix of a point.
test('revert-attempt --folder: the folder goes back to where the attempt began in it', () => {
  const { run, cut, person, at, inputs } = attemptedInFolder();
  const head = sh(run.dir, 'rev-parse', 'HEAD');
  const due = (...more) => call(run.dir, ['revert-attempt', '--inputs', inputs, ...more, '--due'])
    .lines;
  // The step of the fast track has no folder; it began in r-2 on the person's commit, and in
  // the working folder, the source's, before its head.
  const inR2 = ['small-change', 'done', undefined, 'd'.repeat(40), undefined, { 'r-2': person }];
  const inDot = ['small-change', 'done'];
  // A folder with no row of the attempt stays as it is.
  ledgerOf(run.dir, [inDot]);
  const none = 'Nothing to revert: the attempt has no step in r-2.';
  assert.deepEqual(due('--folder', 'r-2'), [none]);
  assert.deepEqual(call(run.dir, ['revert-attempt', '--inputs', inputs, '--folder', 'r-2']).lines,
    [none]);
  assert.equal(sh(run.folder, 'rev-parse', 'HEAD'), at);
  // Each folder counts only its own reverts. A done revert whose commit qory did not push
  // counts for nothing while the folder's HEAD is still at its base.
  const done = 'Nothing to revert: the step revert is done after the newest step small-change ' +
    'of the build ledger.';
  ledgerOf(run.dir, [inR2, ['revert', 'done', 'f'.repeat(40), at, 'r-2']]);
  assert.deepEqual(due('--folder', 'r-2'), [DUE]);
  ledgerOf(run.dir, [inR2, ['revert', 'done']]);
  assert.deepEqual(due('--folder', 'r-2'), [DUE]);
  assert.deepEqual(due(), [done]);
  const revertedR2 = ['revert', 'done', undefined, undefined, 'r-2'];
  ledgerOf(run.dir, [inR2, revertedR2]);
  assert.deepEqual(due('--folder', 'r-2'), [done]);
  assert.deepEqual(due(), [DUE]);
  // A later attempt is due again in r-2, from where it began there; one whose step began there
  // on the head of r-2 made no commit in it.
  ledgerOf(run.dir, [inR2, revertedR2, inR2]);
  assert.deepEqual(due('--folder', 'r-2'), [DUE]);
  ledgerOf(run.dir, [inR2, revertedR2, ['small-change', 'failed', undefined, undefined,
    undefined, { 'r-2': at }]]);
  assert.deepEqual(due('--folder', 'r-2'), ['Nothing to revert: r-2 is where the attempt began.']);
  // The attempt's first commit in r-2 is that of the fix of a point.
  ledgerOf(run.dir, [inDot, ['fix:p1', 'done', undefined, undefined, undefined,
    { 'r-2': person }]]);
  assert.deepEqual(due('--folder', 'r-2'), [DUE]);
  const got = call(run.dir, ['revert-attempt', '--inputs', inputs, '--folder', 'r-2']);
  assert.equal(got.status, 0, got.out + got.err);
  const made = sh(run.folder, 'rev-parse', 'HEAD');
  assert.deepEqual(got.lines,
    [`Reverted to the tree of ${person.slice(0, 12)} in commit ${made}.`]);
  // The person's commits stay: the tree is that of their commit, not of the branch cut.
  assert.equal(sh(run.folder, 'rev-parse', 'HEAD^{tree}'),
    sh(run.folder, 'rev-parse', `${person}^{tree}`));
  assert.notEqual(sh(run.folder, 'rev-parse', 'HEAD^{tree}'),
    sh(run.folder, 'rev-parse', `${cut}^{tree}`));
  assert.equal(sh(run.dir, 'rev-parse', 'HEAD'), head);
  for (const argv of [['--inputs', inputs, '--due', '--folder', 'r-2'], ['--inputs', inputs, '--folder'],
    ['--inputs', inputs, '--folder', 'R_2'], ['--base', cut, '--folder', 'r-2']]) {
    assert.equal(call(run.dir, ['revert-attempt', ...argv]).status, 2, argv.join(' '));
  }
});

// Catches a revert to a base of the build ledger that the folder lacks, with the text of the
// commit of the branch cut, and to one of another branch, which would take back commits of
// the branch that the attempt did not make.
test('revert-attempt --folder: a base of the ledger must be a commit before HEAD', () => {
  const { run, at, inputs } = attemptedInFolder();
  const revert = (base) => {
    ledgerOf(run.dir, [['small-change', 'done', undefined, undefined, undefined,
      { 'r-2': base }]]);
    return call(run.dir, ['revert-attempt', '--inputs', inputs, '--folder', 'r-2']);
  };
  const lacks = revert('1'.repeat(40));
  assert.equal(lacks.status, 3, lacks.out);
  assert.deepEqual(lacks.lines.slice(0, 2), ['Report to a member: the checkout lacks the commit ' +
    'where the attempt began.', `  "${'1'.repeat(40)}", where the attempt began by the build ` +
    'ledger, is no commit of this checkout.']);
  sh(run.folder, 'checkout', '-q', '-b', 'other', 'HEAD~1');
  const other = commitFiles(run.folder, 'another branch', { 'src/other.js': 'exports.o = 1;\n' });
  sh(run.folder, 'checkout', '-q', '-');
  const off = revert(other);
  assert.equal(off.status, 3, off.out);
  assert.deepEqual(off.lines.slice(0, 2), ['Report to a member: the attempt did not begin on ' +
    'this branch.', `  "${other}", where the attempt began by the build ledger, is no ancestor ` +
    'of HEAD.']);
  assert.equal(sh(run.folder, 'rev-parse', 'HEAD'), at);
});

// Catches a revert in a folder that qory's scope check of its commit refuses: with no build
// plan, only the revert of the attempt passes there, to where the attempt began.
test('revert-attempt --folder: the scope check passes the revert in the folder', () => {
  const { run, person, inputs } = attemptedInFolder(null);
  ledgerOf(run.dir, [['small-change', 'done', undefined, undefined, undefined,
    { 'r-2': person }]]);
  // The scope check reads the ledger of the artifact folder of the run's start.
  write(run.snapshot, '.reports/build-ledger.json',
    fs.readFileSync(path.join(run.dir, '.qory/artifacts/.reports/build-ledger.json'), 'utf8'));
  const scope = () => call(run.dir, ['scope', '--plan', '--inputs', inputs, '--folder', 'r-2']);
  write(run.folder, 'src/other.js', 'exports.o = 1;\n');
  sh(run.folder, 'add', '-A');
  sh(run.folder, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m',
    'by hand');
  const other = scope();
  assert.equal(other.status, 1, other.out);
  sh(run.folder, 'reset', '-q', '--hard', 'HEAD~1');
  assert.equal(call(run.dir, ['revert-attempt', '--inputs', inputs, '--folder', 'r-2']).status, 0);
  const passed = scope();
  assert.equal(passed.status, 0, passed.out);
  assert.match(passed.lines.at(-1), /^Passed: 1 changed path in the revert of the attempt/);
});

// Catches a scope check that passes, as the revert of the attempt, a commit with the tree of a
// base of the build ledger that is no commit before HEAD, which revert-attempt refuses.
test('scope --folder: the revert is to a base of the ledger before HEAD', () => {
  const { run, inputs } = attemptedInFolder(null);
  sh(run.folder, 'checkout', '-q', '-b', 'other', 'HEAD~1');
  const other = commitFiles(run.folder, 'another branch', { 'src/other.js': 'exports.o = 1;\n' });
  sh(run.folder, 'checkout', '-q', '-');
  ledgerOf(run.dir, [['small-change', 'done', undefined, undefined, undefined,
    { 'r-2': other }]]);
  write(run.snapshot, '.reports/build-ledger.json',
    fs.readFileSync(path.join(run.dir, '.qory/artifacts/.reports/build-ledger.json'), 'utf8'));
  // The commit that a revert to that base would make.
  const head = sh(run.folder, 'rev-parse', 'HEAD');
  const made = sh(run.folder, '-c', 'user.name=t', '-c', 'user.email=t@example.com',
    'commit-tree', `${other}^{tree}`, '-p', head, '-m', 'Revert the attempt');
  sh(run.folder, 'reset', '-q', '--hard', made);
  const got = call(run.dir, ['scope', '--plan', '--inputs', inputs, '--folder', 'r-2']);
  assert.equal(got.status, 1, got.out);
});

// Catches a scope check that reads the build ledger for the tree of a revert where no revert
// can count: in a folder with a build plan.
test('scope --folder: with a build plan, the check reads no build ledger', () => {
  const run = inFolder();
  write(run.snapshot, '.reports/build-ledger.json', '{"steps":[],"escalations":[]}');
  write(run.folder, 'src/b.js', 'b\n');
  const read = [];
  const exists = fs.existsSync;
  fs.existsSync = (file) => {
    if (String(file).includes('build-ledger')) read.push(String(file));
    return exists(file);
  };
  let got;
  try {
    got = call(run.dir, ['scope', 'deliverable:d-2', '--inputs', run.inputs(), '--folder', 'r-2']);
  } finally {
    fs.existsSync = exists;
  }
  assert.equal(got.status, 0, got.out);
  assert.deepEqual(read, []);
});

test('probe --folder: the copy is of the folder\'s frozen commit', () => {
  const from = checkout();
  commitFiles(from, 'swap', { 'src/a.js': 'exports.add = (a, b) => b + a;\n' });
  // Only the targeted row of ## Commands in r-2 has the path of the check.
  const run = inFolder(from, FOLDER_PLAN(undefined, { targeted: '| targeted | `node tool/runner.js` | ' +
    '`e2e/**` | `out/junit.xml` | junit | none | repository: `package.json` |' }));
  // The folder's entry sets the limit of the targeted checks: the probe takes it.
  const inputs = run.inputs({ harness_extensions: { 'software-factory': {
    command_limits_minutes: { targeted_checks: 7 } } } });
  write(run.dir, '.qory/artifacts/p.patch', PATCH('exports.add = (a, b) => b + a;', 'exports.add = (a, b) => a - b;'));
  const probe = (...more) => call(run.dir, ['probe', '.qory/artifacts/p.patch', 'targeted',
    'tests/a.test.js', '--inputs', inputs, ...more]);
  const caught = probe('--folder', 'r-2');
  assert.equal(caught.status, 0, caught.out);
  assert.match(caught.lines.at(-1), /^The tests catch the planted fault: "tests\/a\.test\.js" turns red with the patch on [0-9a-f]{12}\./);
  assert.deepEqual([lastRecord(run.dir).commit, lastRecord(run.dir).limit_minutes],
    [sh(run.folder, 'rev-parse', 'HEAD'), 7]);
  // In the working folder no targeted row has the path of the check.
  const working = probe();
  assert.equal(working.status, 3, working.out);
  assert.match(working.lines[0], /^Probe a check whose path matches the Test files of a /);
  const wrong = probe('--folder', 'R_2');
  assert.equal(wrong.status, 2, wrong.out);
  assert.equal(wrong.err.split('\n')[0], 'Give --folder once, with the name of a folder of the run.');
  const unknown = probe('--folder', 'r-9');
  assert.equal(unknown.status, 3, unknown.out);
  assert.equal(unknown.lines[0], 'Give --folder the name of a folder of the run, then run probe again.');
  const bare = call(run.dir, ['probe', '.qory/artifacts/p.patch', 'targeted', 'tests/a.test.js', '--folder', 'r-2']);
  assert.equal(bare.status, 2, bare.out);
  assert.equal(bare.err.split('\n')[0], 'Give --folder with --inputs <path>.');
});

// FOLDER_ROWS are the rows of ## Commands in r-2, and FOLDER_COMMANDS the commands that the
// qory.yaml of r-2 sets: each kind runs ARGS under its own name, so calls-<name>.log shows in
// which checkout it ran.
const FOLDER_ROWS = [targetedRow('t2', '**')];
const FOLDER_COMMANDS = Object.fromEntries(['lint', 'types', 'build'].map((kind) =>
  [kind, `node tool/args.js ${kind}2`]));

// argsFolder returns inFolder of a checkout with ARGS, whose outputs git ignores, plan and
// name.
function argsFolder(plan = FOLDER_PLAN(FOLDER_ROWS), name = undefined) {
  const from = checkout(null);
  commitFiles(from, 'tools', { 'tool/args.js': ARGS, '.gitignore': '.qory/\ncalls-*.log\nout/\n' });
  return inFolder(from, plan, name);
}

test('run --folder: each kind runs its command of the folder in the folder, with the folder\'s limits', () => {
  const run = argsFolder();
  const inputs = run.inputs({ harness_extensions: { 'software-factory': {
    command_limits_minutes: { fast_checks: 7 } } }, commands: FOLDER_COMMANDS });
  const head = sh(run.folder, 'rev-parse', 'HEAD');
  for (const [kind, name, minutes, ...paths] of [['lint', 'lint2', 7], ['types', 'types2', 7],
    ['build', 'build2', 7], ['targeted', 't2', 5, 'tests/a.test.js']]) {
    const got = call(run.dir, ['run', kind, ...paths, '--inputs', inputs, '--folder', 'r-2']);
    assert.equal(got.status, 0, `${kind}: ${got.out}`);
    assert.match(got.lines.at(-1), new RegExp(`^Ran ${kind} on ${head.slice(0, 12)}: green`));
    assert.equal(calls(run.folder, name).length, 1, kind);
    assert.equal(calls(run.dir, name).length, 0, kind);
    const record = lastRecord(run.dir);
    assert.deepEqual([record.folder, record.commit, record.clean, record.limit_minutes],
      ['r-2', head, true, minutes], kind);
  }
  // Without --folder, the working folder takes its own commands, which set none, and its
  // record has no folder.
  const working = call(run.dir, ['run', 'lint', '--inputs', inputs]);
  assert.equal(working.status, 0, working.out);
  assert.match(working.lines.at(-1), /^Ran no lint command on /);
  assert.deepEqual(calls(run.folder, 'lint2').length, 1);
  const record = lastRecord(run.dir);
  assert.deepEqual([Object.hasOwn(record, 'folder'), record.commit],
    [false, sh(run.dir, 'rev-parse', 'HEAD')]);
});

test('run --folder: a section, a targeted row or a checkout that the folder lacks exits 3, and wrong arguments exit 2', () => {
  const run = argsFolder(FOLDER_PLAN([]));
  const inputs = run.inputs({ harness_extensions: {} });
  const inR2 = (...argv) => call(run.dir, ['run', ...argv, '--inputs', inputs, '--folder', 'r-2']);
  const targeted = inR2('targeted');
  assert.equal(targeted.status, 3, targeted.out);
  assert.equal(targeted.lines[0], 'Add the kind targeted to ## Commands in r-2 of the build plan, then push it: version 1 has none.');
  for (const [argv, line] of [[['run', 'lint', '--folder', 'r-2'], 'Give --folder with --inputs <path>.'],
    [['run', 'lint', '--inputs', inputs, '--folder', 'R_2'], 'Give --folder once, with the name of a folder of the run.'],
    [['run', 'lint', '--inputs', inputs, '--folder', 'r-2', '--folder', 'r-2'], 'Give --folder once, with the name of a folder of the run.'],
    [['run', 'locked', '--inputs', inputs, '--folder', 'r-2'], 'Give run locked no --folder.']]) {
    const got = call(run.dir, argv);
    assert.equal(got.status, 2, `${argv.join(' ')}: ${got.out}`);
    assert.equal(got.err.split('\n')[0], line);
  }
  const unknown = call(run.dir, ['run', 'lint', '--inputs', inputs, '--folder', 'r-9']);
  assert.equal(unknown.status, 3, unknown.out);
  assert.equal(unknown.lines[0], 'Give --folder the name of a folder of the run, then run run lint again.');
  fs.renameSync(run.folder, `${run.folder}-gone`);
  const gone = inR2('lint');
  assert.equal(gone.status, 3, gone.out);
  assert.deepEqual(gone.lines.slice(0, 2), ['Start the run again from the work item.',
    '  .qory/change-requests/r-2 is not the top folder of a git checkout.']);
  fs.renameSync(`${run.folder}-gone`, run.folder);
  // A build plan with no section of the folder.
  const bare = argsFolder(FOLDER_PLAN().split('\n## Commands in r-2')[0]);
  const none = call(bare.dir, ['run', 'lint', '--inputs', bare.inputs({ harness_extensions: {} }),
    '--folder', 'r-2']);
  assert.equal(none.status, 3, none.out);
  assert.deepEqual(none.lines.slice(0, 2), ['Push a build plan that passes its check.',
    '  The newest version has no table with the columns Kind, Command, Test files, Result file, Result format, Rerun, Source under ## Commands in r-2.']);
});

test('run --folder: with a long folder name, a first line says the folder\'s section and the next line names it', () => {
  const name = 'example-org-web-12-1a2b3c4d';
  const run = argsFolder(FOLDER_PLAN([
    '| targeted | none | none | none | none | none | The folder has no tests. |',
  ]).replaceAll('r-2', name), name);
  const inputs = run.inputs({ harness_extensions: {}, commands: { lint: FOLDER_COMMANDS.lint } });
  const inIt = (kind) => call(run.dir, ['run', kind, '--inputs', inputs, '--folder', name]);
  const section = `  The section is ## Commands in ${name}.`;
  const targeted = inIt('targeted');
  assert.equal(targeted.status, 1, targeted.out);
  assert.deepEqual(targeted.lines.slice(0, 3), ['Set a targeted command in the folder\'s section of the build plan, then push it.', section,
    '  Without one no test runs, and a run with zero tests is red.']);
  // The lint command of the folder runs in the folder.
  assert.equal(inIt('lint').status, 0);
  assert.equal(calls(run.folder, 'lint2').length, 1);
});

test('run --folder: on the fast track, a path for run targeted names the folder\'s section', () => {
  const run = argsFolder();
  const table = ['| Kind | Command | Test files | Result file | Result format | Rerun | Source |',
    '|---|---|---|---|---|---|---|', ...FOLDER_ROWS.slice(1)].join('\n');
  approvedProposal(run.snapshot,
    `${proposalText(FAST_TRACK, COMMAND_ROWS)}\n## Commands in r-2\n\n${table}\n`);
  const inputs = run.inputs();
  const data = JSON.parse(fs.readFileSync(inputs, 'utf8'));
  fs.writeFileSync(inputs, JSON.stringify({ ...data, track: 'fast-track' }));
  const got = call(run.dir, ['run', 'targeted', 'tests/a.test.js', '--inputs', inputs,
    '--folder', 'r-2']);
  assert.equal(got.status, 3, got.out);
  assert.deepEqual(got.lines.slice(0, 2), ['Give run targeted no path: the fast track runs ' +
    'only its full suite.', '  ## Commands in r-2 of the approved proposal has no targeted row.']);
});

// ---- the files that a check changes ----------------------------------------------------------

// changedRepo returns { dir, status, run } of a checkout with the tracked files AGENTS.md,
// src/a.js and docs/old.md. run runs lint with command, a program of node.
function changedRepo() {
  const dir = checkout();
  commitFiles(dir, 'files', { 'AGENTS.md': 'one\ntwo\n', 'src/a.js': 'exports.a = 1;\n',
    'docs/old.md': 'old\n' });
  const status = () => sh(dir, 'status', '--porcelain').split('\n').filter(Boolean)
    .map((line) => line.trim());
  const run = (source) => {
    write(dir, '.qory/change.js', `const fs = require('fs');\n${source}\n`);
    return call(dir, ['run', 'lint', '--inputs', inputsFile(commandsIn({
      lint: 'node .qory/change.js' }))]);
  };
  return { dir, status, run };
}

// savedIn returns the text of file in the folder that a line of got says has the changed content.
const savedIn = (dir, got, file) => {
  const line = got.lines.find((one) => one.startsWith('  The changed content is in '));
  const folder = /in (\S+)\/\.$/.exec(line)[1];
  return fs.readFileSync(path.join(dir, '.qory/artifacts', folder, file), 'utf8');
};

test('run: a tracked file that a check changes or deletes is put back, and its content kept', () => {
  // Catches: a block that a dev server adds to AGENTS.md, for which freeze refuses the step.
  const { dir, status, run } = changedRepo();
  const got = run("fs.appendFileSync('AGENTS.md', 'three\\n'); fs.rmSync('docs/old.md');");
  assert.equal(got.status, 0, got.out);
  assert.match(got.lines.at(-1), /: green\.$/);
  const at = got.lines.indexOf('Leave these 2 files as they are: they changed during this check ' +
    'and were put back.');
  assert.deepEqual(got.lines.slice(at + 1, at + 3), ['  "AGENTS.md"', '  "docs/old.md"'], got.out);
  assert.deepEqual(status(), []);
  assert.equal(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), 'one\ntwo\n');
  assert.equal(savedIn(dir, got, 'AGENTS.md'), 'one\ntwo\nthree\n');
  // A check that removes lines, and that is red, does the same.
  const red = run("fs.writeFileSync('AGENTS.md', 'one\\n'); process.exit(1);");
  assert.match(red.lines.at(-1), /: red\.$/);
  assert.ok(red.lines.includes('Leave this file as it is: it changed during this check and was put ' +
    'back.'), red.out);
  assert.equal(savedIn(dir, red, 'AGENTS.md'), 'one\n');
  assert.deepEqual(status(), []);
  // A deleted file has no content to keep.
  const gone = run("fs.rmSync('docs/old.md');");
  assert.ok(gone.lines.includes('  "docs/old.md"'), gone.out);
  assert.ok(!gone.out.includes('The changed content'), gone.out);
  assert.deepEqual(status(), []);
});

test('run: a file changed before, in the Files of the step or by a commit stays, and is named', () => {
  // Catches: a put-back that loses work: an edit from before the check, or a generated file that
  // belongs in the commit of the step.
  const { dir, status, run } = changedRepo();
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), 'mine\n');
  const look = 'Look at this file: it changed during this check.';
  const edited = run("fs.appendFileSync('AGENTS.md', 'three\\n');");
  assert.deepEqual(edited.lines.slice(1, 3), [look, '  "AGENTS.md"'], edited.out);
  assert.equal(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), 'mine\nthree\n');
  // An edit that the check does not touch, and a new file, have no line.
  const other = run("fs.writeFileSync('new.md', 'x');");
  assert.equal(other.lines.length, 2, other.out);
  assert.deepEqual(status(), ['M AGENTS.md', '?? new.md']);
  // d-1 has src/a.js in its Files.
  ledgerAt(dir, sh(dir, 'rev-parse', 'HEAD'));
  const ledger = path.join(dir, '.qory/artifacts/.reports/build-ledger.json');
  const data = JSON.parse(fs.readFileSync(ledger, 'utf8'));
  const running = (id) => {
    data.steps[0] = { ...data.steps[0], id, state: 'running' };
    fs.writeFileSync(ledger, JSON.stringify(data));
  };
  running('deliverable:d-1');
  const step = run("fs.writeFileSync('src/a.js', 'made\\n'); fs.writeFileSync('docs/old.md', 'x');");
  assert.deepEqual(step.lines.slice(1, 3), ['Leave this file as it is: it changed during this ' +
    'check and was put back.', '  "docs/old.md"'], step.out);
  assert.ok(step.lines.includes('  "src/a.js"'), step.out);
  assert.equal(fs.readFileSync(path.join(dir, 'src/a.js'), 'utf8'), 'made\n');
  assert.equal(fs.readFileSync(path.join(dir, 'docs/old.md'), 'utf8'), 'old\n');
  // With a step that the plan does not have, the Files are not known, so nothing goes back.
  running('deliverable:d-9');
  const lost = run("fs.writeFileSync('docs/old.md', 'y');");
  assert.deepEqual(lost.lines.slice(1, 3), [look, '  "docs/old.md"'], lost.out);
  sh(dir, 'checkout', '-q', 'docs/old.md');
  fs.rmSync(ledger);
  const moved = run("fs.writeFileSync('docs/old.md', 'z');\nrequire('child_process').execFileSync(" +
    "'git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'x', " +
    "'src/a.js']);");
  assert.ok(moved.lines.includes('  "docs/old.md"'), moved.out);
  assert.ok(!moved.lines.some((line) => line.startsWith('Leave ')), moved.out);
  assert.equal(fs.readFileSync(path.join(dir, 'docs/old.md'), 'utf8'), 'z');
});

test('run targeted and run locked put back a file that a test changes', () => {
  const dir = checkout();
  commitFiles(dir, 'files', { 'AGENTS.md': 'one\n', 'tests/a.test.js':
    "require('fs').appendFileSync('AGENTS.md', 'two\\n');\n" });
  const line = 'Leave this file as it is: it changed during this check and was put back.';
  const got = call(dir, ['run', 'targeted', 'tests/a.test.js']);
  assert.ok(got.lines.includes(line), got.out);
  assert.match(got.lines.at(-1), /: green, 1 test\.$/);
  lockOf(dir, [{ checks: [{ criterion: 'ac-1', path: 'tests/a.test.js',
    command: 'node tool/runner.js tests/a.test.js' }] }]);
  const locked = call(dir, ['run', 'locked']);
  assert.ok(locked.lines.includes(line), locked.out);
  assert.equal(lastRecord(dir).checks[0].state, 'green');
  assert.equal(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), 'one\n');
});

// ---- a green check runs once per state -------------------------------------------------------

// countedCheckout returns a checkout whose lint, types, build and targeted commands, and the
// locked checks of ac-1 and ac-2, are tool/count.js: it adds its arguments to the file ran in
// the folder .qory, then runs tool/runner.js for tests, or exits 2 with FAKE_RED. With
// FAKE_LEAVE it writes that file first, and with FAKE_REMOVE it removes that file.
// row is the targeted rows of its plan.
function countedCheckout(row = '| targeted | `node tool/count.js tests` | `**` | ' +
  '`out/junit.xml` | junit | none | x |') {
  const locked = (at) => ({ criterion: `ac-${at}`, path: `tests/ac${at}.test.js`,
    command: `node tool/count.js tests tests/ac${at}.test.js` });
  const dir = lockedCheckout({ checks: [locked(1), locked(2)] }, PLAN({ targeted: row }));
  commitFiles(dir, 'count', { '.gitignore': '.qory/\ncache/\n', 'tool/count.js': `
const fs = require('fs');
const [kind] = process.argv.splice(2, 1);
fs.appendFileSync(${JSON.stringify(path.join(dir, '.qory/ran'))}, kind + '\\n');
if (process.env.FAKE_LEAVE) fs.writeFileSync(process.env.FAKE_LEAVE, 'left\\n');
if (process.env.FAKE_REMOVE) fs.rmSync(process.env.FAKE_REMOVE);
process.argv = process.argv.filter((one) => one !== 'tests');
if (kind === 'tests') require('./runner.js');
else process.exitCode = process.env.FAKE_RED ? 2 : 0;
` });
  return dir;
}

// The commands of qory.yaml in the inputs of a counted checkout.
const COUNTED = Object.fromEntries(['lint', 'types', 'build']
  .map((kind) => [kind, `node tool/count.js ${kind}`]));

// buildSession returns run(argv, options), a call in session 1 of a run in dir, a counted
// checkout, which exits with exits, 0 by default, and returns the result with ran, the number of
// commands that it ran.
// qory has further members of qory in inputs.json, and home is the HOME of an earlier session.
function buildSession(dir, qory = {}, home = undefined) {
  const made = verifyRun(dir, { steps: false });
  const data = JSON.parse(fs.readFileSync(path.join(made.home, 'inputs.json'), 'utf8'));
  const session = fetchHome({ qory: { ...data.qory, commands: COUNTED,
    workflow: { name: 'implement-plan' }, ...qory } });
  const env = { ...made.env, ...session.env, ...(home ? { HOME: home } : {}), QORY_SESSION: '1',
    QORY_HARNESS_HOME: path.dirname(session.inputs) };
  const count = () => (fs.existsSync(path.join(dir, '.qory/ran'))
    ? fs.readFileSync(path.join(dir, '.qory/ran'), 'utf8').split('\n').length - 1 : 0);
  const run = (argv, { env: more = {}, exits = 0, ...options } = {}) => {
    const before = count();
    const got = call(options.cwd || dir, ['run', ...argv, '--inputs', session.inputs],
      { ...options, env: { ...env, ...more } });
    assert.equal(got.status, exits, got.out + got.err);
    return { ...got, ran: count() - before };
  };
  return Object.assign(run, { home: env.HOME });
}

const A_TEST = ['targeted', 'tests/a.test.js'];
// Each kind of check, with the number of commands of a run.
const EACH_KIND = [[A_TEST, 1], [['lint'], 1], [['types'], 1], [['build'], 1],
  [['locked', 'ac-1'], 1], [['locked'], 2]];

// green asserts that run runs each check of list, that it is green, and that the same call then
// runs no command.
function green(run, list = [A_TEST, ['lint'], ['locked', 'ac-1']]) {
  for (const argv of list) {
    run(argv);
    assert.equal(run(argv).ran, 0, argv.join(' '));
  }
}

test('run in a Build session: a check that is green on the same state does not run again', () => {
  // Catches: each check run by the developer, then again by the session, with no change between.
  for (const name of ['implement-plan', 'implement-fast-track']) {
    const dir = countedCheckout();
    const run = buildSession(dir, { workflow: { name } });
    const commit = sh(dir, 'rev-parse', 'HEAD').slice(0, 12);
    for (const [argv, commands] of EACH_KIND) {
      const [what, were] = argv.join() === 'locked' ? ['the locked checks', 'they were']
        : [argv === A_TEST ? 'targeted' : argv.join(' '), 'it was'];
      const first = run(argv);
      assert.equal(first.ran, commands, first.out);
      const kept = records(dir);
      const again = run(argv);
      assert.equal(again.ran, 0, again.out);
      assert.deepEqual(again.lines, [
        `The output and the record are in .reports/runs/, as ${kept.at(-1).id}.`,
        `Did not run ${what} again on ${commit}: ${were} green at ` +
        `${kept.at(-1).at.slice(11, 16)}, and no file changed since.`]);
      assert.deepEqual(records(dir), kept);
    }
    // A file that git ignores is not seen.
    write(dir, 'cache/x', 'x\n');
    assert.equal(run(['locked', 'ac-1', 'ac-2']).ran, 0);
  }
});

test('run in a Build session: a green run of one row counts for that row, never for every row', () => {
  // Catches: a run of every test tool that is left out because one of them was green.
  const row = (name) => `| targeted | \`NAME=${name} node tool/count.js tests\` | \`${name}/**\` | ` +
    '`out/junit.xml` | junit | none | x |';
  const dir = countedCheckout(`${row('unit')}\n${row('e2e')}`);
  const run = buildSession(dir);
  const first = ['targeted', '--row', '1'];
  assert.equal(run(first).ran, 1);
  const again = run(first);
  assert.equal(again.ran, 0);
  assert.match(again.lines[1], /^Did not run targeted row 1 again on /);
  assert.equal(run(['targeted', '--row', '2']).ran, 1);
  assert.equal(run(['targeted']).ran, 2);
  assert.equal(run(['targeted']).ran, 0);
});

// Catches: ten runs of a test that fails at times, of which nine print the first green.
test('run in fix-failed-checks: a green test file runs again at each call', () => {
  const run = buildSession(countedCheckout(), { workflow: { name: 'fix-failed-checks' } });
  for (let at = 0; at < 3; at += 1) assert.equal(run(A_TEST).ran, 1);
});

test('run in a Build session: the first check of a session installs before it compares', () => {
  // Catches: a check that counts although its own call installs again, and an install that is
  // newer than the check it ran for, so that the check runs twice.
  const dir = countedCheckout();
  const install = { install: 'node tool/count.js install' };
  const first = buildSession(dir, install);
  assert.equal(first(['lint']).ran, 2);
  assert.equal(first(['lint']).ran, 0);
  const second = buildSession(dir, install);
  assert.equal(second(['lint']).ran, 2);
  assert.equal(second(['lint']).ran, 0);
  // The fetch comes with the first tests, and may change what lint reads.
  assert.equal(second(A_TEST).ran, 1);
  assert.equal(second(['lint']).ran, 1);
  green(buildSession(dir), [['locked', 'ac-1']]);
});

test('run in a Build session: each session of a run runs each check once', () => {
  // Catches: a session in a new container that counts the green of an earlier session.
  const list = [['lint'], ['types'], ['build'], A_TEST, ['locked', 'ac-1']];
  for (const more of [{}, { fetch: undefined }]) {
    const dir = countedCheckout();
    for (const number of ['1', '2']) {
      const run = buildSession(dir, more);
      const env = { QORY_SESSION: number };
      for (const argv of list) assert.equal(run(argv, { env }).ran, 1, argv.join(' '));
      for (const argv of list.slice(3)) assert.equal(run(argv, { env }).ran, 0, argv.join(' '));
      // The fetch of the first tests ended the rule for the checks before it.
      for (const argv of list.slice(0, 3)) {
        assert.equal(run(argv, { env }).ran, 'fetch' in more ? 0 : 1, argv.join(' '));
      }
    }
    assert.equal(records(dir).some((one) => one.verb === 'fetch'), !('fetch' in more));
  }
  // With no valid number, no session is known.
  const run = buildSession(countedCheckout(), { fetch: undefined });
  for (const number of [undefined, '', '0', 'x']) {
    for (const argv of [['lint'], ['lint'], ['locked', 'ac-1'], ['locked', 'ac-1']]) {
      assert.equal(run(argv, { env: { QORY_SESSION: number } }).ran, 1, argv.join(' '));
    }
  }
});

test('run locked in a Build session: a green run counts for each criterion that it has', () => {
  // Catches: a criterion that runs again right after a green run of every locked check.
  const dir = countedCheckout();
  const run = buildSession(dir);
  // Another session of the run, which runs each check, in the same container.
  const verify = buildSession(dir, { workflow: { name: 'verify-implementation' } }, run.home);
  const one = ['locked', 'ac-1'];
  const red = (id) => verify(['locked', id], { env: { FAKE_MODE: 'zero' }, exits: 1 });
  assert.equal(run(one).ran, 1);
  // A green record with only some of the criteria, and none is put together.
  assert.equal(run(['locked', 'ac-2']).ran, 1);
  const full = run(['locked']);
  assert.equal(full.ran, 2);
  const fewer = run(one);
  assert.equal(fewer.ran, 0);
  assert.equal(fewer.lines[0], full.lines.at(-2));
  assert.match(fewer.lines[1], /^Did not run locked ac-1 again on /);
  // A newer green record with fewer criteria, and a red one with another criterion.
  assert.equal(verify(one).ran, 1);
  assert.equal(run(['locked']).ran, 0);
  assert.equal(red('ac-2').ran, 1);
  assert.equal(run(one).ran, 0);
  // A red record with one of the criteria.
  assert.equal(run(['locked']).ran, 2);
  assert.equal(red('ac-1').ran, 1);
  assert.equal(run(['locked']).ran, 2);
  assert.equal(red('ac-1').ran, 1);
  assert.equal(run(one).ran, 1);
});

test('run in a Build session: a check runs again on each other state', () => {
  const dir = countedCheckout();
  commitFiles(dir, 'more', { 'src/b.js': 'exports.b = 1;\n' });
  write(dir, '.qory/kept.txt', 'kept\n');
  sh(dir, 'add', '-f', '.qory/kept.txt');
  commitFiles(dir, 'kept', { 'src/b.js': 'exports.b = 2;\n' });
  const run = buildSession(dir);
  const list = [A_TEST, ['lint'], ['locked', 'ac-1']];
  green(run, list);
  const again = (why, by = run, options = {}) => {
    for (const argv of list) assert.equal(by(argv, options).ran, 1, `${why}: ${argv.join(' ')}`);
  };
  // A changed file and a new one; put back, the state is the same.
  for (const [file, was] of [['src/b.js', 'exports.b = 2;\n'], ['new.txt', null]]) {
    write(dir, file, 'changed\n');
    again(file);
    again(file);
    if (was === null) fs.rmSync(path.join(dir, file));
    else write(dir, file, was);
    for (const argv of list) assert.equal(run(argv).ran, 0, `${file} ${argv.join(' ')}`);
  }
  // A tracked file under .qory, which clean of a record does not count.
  write(dir, '.qory/kept.txt', 'changed\n');
  again('.qory');
  again('.qory');
  write(dir, '.qory/kept.txt', 'kept\n');
  again('.qory put back');
  green(run, list);
  // Another run, and another checkout with the same commit and records.
  const other = `${dir}-other`;
  fs.cpSync(dir, other, { recursive: true, verbatimSymlinks: true });
  again('top', run, { cwd: other });
  again('run id', buildSession(dir, { run_id: 'run_2' }, run.home));
  // Another path, command, set of criteria.
  assert.equal(run(['targeted', 'tests/ac1.test.js']).ran, 1);
  assert.equal(run(['targeted']).ran, 1);
  assert.equal(run(['locked', 'ac-2']).ran, 1);
  assert.equal(run(['locked']).ran, 2);
  assert.equal(buildSession(dir, { commands: { lint: 'node tool/count.js lint --all' } },
    run.home)(['lint']).ran, 1);
  // Two kinds with one command.
  assert.equal(buildSession(dir, { commands: { ...COUNTED, types: COUNTED.lint } },
    run.home)(['types']).ran, 1);
  // A new commit, with no change of a file.
  green(run, list);
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q',
    '--allow-empty', '-m', 'empty');
  again('commit');
  green(run, list);
  // A new version of the build plan, then of the lock.
  const store = path.join(dir, '.qory/artifacts');
  const second = (type) => {
    fs.cpSync(path.join(store, type, 'main/v1'), path.join(store, type, 'main/v2'),
      { recursive: true });
    const index = JSON.parse(fs.readFileSync(path.join(store, 'index.json'), 'utf8'));
    const listed = index.artifacts.find((one) => one.type === type);
    listed.versions.unshift({ ...listed.versions[0], id: `${type}_2`, number: 2 });
    listed.newest_version = 2;
    fs.writeFileSync(path.join(store, 'index.json'), JSON.stringify(index));
  };
  second('build-plan');
  again('build plan');
  green(run, list);
  second('acceptance-lock');
  assert.equal(run(['locked', 'ac-1']).ran, 1);
  assert.equal(run(['lint']).ran, 0);
});

test('run in a Build session: the commands of two targeted rows and the paths compare', () => {
  const dir = countedCheckout();
  const plan = path.join(dir, '.qory/artifacts/build-plan/main/v1/build-plan.md');
  const row = (name, tests, more = '') => `| targeted | \`node tool/count.js tests${more}\` | ` +
    `\`${tests}\` | \`out/junit.xml\` | junit | none | ${name} |`;
  const rows = (more) => fs.writeFileSync(plan, PLAN({ targeted:
    `${row('a', 'tests/a.test.js')}\n${row('b', 'tests/ac*.test.js', more)}` }));
  rows('');
  const run = buildSession(dir);
  const both = ['targeted', 'tests/a.test.js', 'tests/ac1.test.js'];
  assert.equal(run(both).ran, 2);
  assert.equal(run(both).ran, 0);
  rows(' tests/ac2.test.js');
  assert.equal(run(both).ran, 2);
  // The Result file and the format, of one row of several and of a single one.
  for (const [argv, ran, made] of [[both, 2, (one) => `${row('a', 'tests/a.test.js')}\n${one}`],
    [A_TEST, 1, (one) => one]]) {
    const plain = row('b', argv === both ? 'tests/ac*.test.js' : '**');
    const put = (one) => fs.writeFileSync(plan, PLAN({ targeted: made(one) }));
    put(plain);
    run(argv);
    assert.equal(run(argv).ran, 0);
    for (const [was, now] of [['out/junit.xml', 'out/other.xml'], ['| junit |', '| tap |']]) {
      put(plain.replace(was, now));
      assert.equal(run(argv, { exits: 1 }).ran, ran, now);
      put(plain);
      assert.equal(run(argv).ran, 0);
    }
  }
  // Two files of one folder give the same command.
  fs.writeFileSync(plan, PLAN({ targeted: row('a', '**', ' {folder}') }));
  green(run, [A_TEST]);
  assert.equal(run(['targeted', 'tests/ac1.test.js']).ran, 1);
});

test('run in a Build session: only a green record with no line, the newest of its state, counts', () => {
  const dir = countedCheckout();
  const run = buildSession(dir);
  // Another session of the run, which runs each check, in the same container.
  const verify = buildSession(dir, { workflow: { name: 'verify-implementation' } }, run.home);
  green(run);
  // A newer red run of the same state.
  verify(['lint'], { env: { FAKE_RED: '1' } });
  assert.equal(run(['lint']).ran, 1);
  assert.equal(run(['lint']).ran, 0);
  // A test that passed only alone: green, with a line.
  const flaky = run(['targeted', 'tests/ac1.test.js', 'tests/ac2.test.js'],
    { env: { FAKE_MODE: 'once', FAKE_COUNT: path.join(dir, '.qory/once') } });
  assert.match(flaky.lines.at(-1), /: green, 2 tests, 2 files green only alone\.$/);
  assert.equal(run(['targeted', 'tests/ac1.test.js', 'tests/ac2.test.js']).ran, 1);
  // A check that leaves a new file, which is then removed.
  for (const argv of [['types'], ['locked', 'ac-2']]) {
    assert.equal(run(argv, { env: { FAKE_LEAVE: 'left.txt' } }).ran, 1);
    fs.rmSync(path.join(dir, 'left.txt'));
    assert.equal(run(argv).ran, 1, argv.join(' '));
    assert.equal(run(argv).ran, 0, argv.join(' '));
  }
  // A check that removes the changed file: the next change is another state.
  for (let at = 0; at < 2; at += 1) {
    write(dir, 'left.txt', `${at}\n`);
    assert.equal(run(['build'], { env: { FAKE_REMOVE: 'left.txt' } }).ran, 1);
  }
  assert.equal(run(['build']).ran, 1);
  // A record that a second run writes is of another check.
  green(run, [['locked']]);
  assert.match(run(['locked', '--second-run']).lines.at(-1), /^Ran no locked check again /);
  assert.equal(lastRecord(dir).second_run, true);
  assert.equal(run(['locked']).ran, 0);
  // Each newer record that ends the rule, or that cannot be read.
  const folder = path.join(dir, '.qory/artifacts/.reports/runs');
  const newer = (text) => {
    const file = path.join(folder, `9999-${sha256(__filename).slice(0, 6)}.json`);
    fs.writeFileSync(file, text);
    assert.equal(run(['lint']).ran, 1, text);
    fs.rmSync(file);
    assert.equal(run(['lint']).ran, 0);
  };
  for (const verb of ['install', 'fetch', 'command']) {
    newer(JSON.stringify({ verb, state: 'green', reasons: [] }));
  }
  for (const text of ['{', 'null', '[]x']) newer(text);
  // An old record lacks a member. The step checks write a red record with no reasons.
  const { id } = records(dir).findLast((one) => one.kind === 'lint');
  const file = path.join(folder, `${id}.json`);
  const text = fs.readFileSync(file, 'utf8');
  for (const [name, value] of [['run_id'], ['top'], ['clean_after'], ['reasons'], ['at'],
    ['state', 'red']]) {
    for (const one of records(dir)) {
      if (one.kind === 'lint' && one.id !== id) fs.rmSync(path.join(folder, `${one.id}.json`));
    }
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(text), [name]: value }));
    assert.equal(run(['lint']).ran, 1, name);
  }
});

test('run: a check always runs outside Build, for lock, in the step checks and on the start commit', () => {
  const dir = countedCheckout();
  const run = buildSession(dir);
  const list = [A_TEST, ['lint'], ['locked', 'ac-1']];
  green(run, list);
  const always = (why, by, options, some = list) => {
    for (const argv of some) assert.equal(by(argv, options).ran, 1, `${why}: ${argv.join(' ')}`);
  };
  for (const workflow of [{ name: 'verify-implementation' }, { name: 'resolve-conflicts' },
    undefined]) {
    always(workflow && workflow.name, buildSession(dir, { workflow }, run.home));
  }
  // A run with more checkouts than one: a further repository, or the folder of a change request.
  const start = { path: dir, commit: sh(dir, 'rev-parse', 'HEAD') };
  const further = { ...start, path: path.join(dir, '.qory/repositories/example-org/web') };
  const folder = '.qory/change-requests/r-2';
  always('further', buildSession(dir, { start_commits: [start, further] }, run.home));
  always('folder', buildSession(dir, { start_commits: [start, { ...start,
    path: path.join(dir, folder) }], change_requests: [{ name: 'r-1', folder: '.',
    why: 'source' }, { name: 'r-2', folder, why: 'source' }] }, run.home));
  // A read target is no checkout of the run's work.
  green(buildSession(dir, { start_commits: [start, { ...further, read_only: true }] },
    run.home), list);
  green(run, list);
  always('lock', run, { everySkip: true }, [A_TEST]);
  ledgerAt(dir, start.commit);
  always('--start', run, {}, [['lint', '--start'], ['lint', '--start']]);
  green(run, list);
  const ledger = path.join(dir, '.qory/artifacts/.reports/build-ledger.json');
  fs.writeFileSync(ledger, fs.readFileSync(ledger, 'utf8').replace('"kind":"deliverable"',
    '"kind":"checks"').replace('deliverable:d-1', 'checks').replace('"failed"', '"running"'));
  always('step checks', run);
});

test('run locked in a Build session: a lock with a file in a further repository always runs', () => {
  const { dir, web } = furtherCheckout();
  write(dir, 'tool/runner.js', `require('fs').appendFileSync(${JSON.stringify(
    path.join(dir, '.qory/ran'))}, 'x\\n');\n${RUNNER}`);
  write(web, 'src/login.js', 'exports.ok = true;\n');
  for (const top of [dir, web]) {
    sh(top, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-a', '-m',
      'work');
  }
  const run = buildSession(dir);
  for (let at = 0; at < 2; at += 1) assert.equal(run(['locked']).ran, 1);
  assert.deepEqual([lastRecord(dir).state, lastRecord(dir).clean], ['green', true]);
});

// ---- the app of the checks -------------------------------------------------------------------

// SERVE is the program of a serve command: an app that answers each GET with ok, on the port
// of its first argument.
const SERVE = "require('http').createServer((q, s) => s.end('ok'))" +
  ".listen(Number(process.argv[2]), '127.0.0.1');\n";
// APP_CHECK is a test file that passes only when the app answers ok at a path below
// QORY_APP_ADDRESS, and writes the address to out/address.txt.
const APP_CHECK = "const fs = require('fs');\n" +
  "fs.mkdirSync('out', { recursive: true });\n" +
  "fs.writeFileSync('out/address.txt', String(process.env.QORY_APP_ADDRESS));\n" +
  "const got = require('child_process').execFileSync(process.execPath, ['-e', " +
  "\"fetch(new URL('/health', process.env.QORY_APP_ADDRESS)).then((r) => r.text())" +
  ".then((t) => process.stdout.write(t))\"], { encoding: 'utf8' });\n" +
  "if (got !== 'ok') throw new Error('app');\n";

// standIn resolves to { env, close } of a session with a Docker daemon: env has DOCKER_HOST
// with a unix socket that a stand-in listens on, which takes the connection of run's probe,
// and close stops it.
let standIns = 0;
async function standIn() {
  standIns += 1;
  const socket = path.join(tmp, `docker-${standIns}.sock`);
  const server = require('node:net').createServer((one) => one.end());
  await new Promise((resolve) => { server.listen(socket, resolve); });
  return { env: { DOCKER_HOST: `unix://${socket}`, FAKE_MODE: 'real' },
    close: () => new Promise((resolve) => { server.close(resolve); }) };
}

// NO_DAEMON is the env of a session with no Docker daemon: its DOCKER_HOST names no socket.
const NO_DAEMON = { DOCKER_HOST: `unix://${path.join(tmp, 'no-docker.sock')}`,
  FAKE_MODE: 'real' };

// freePort resolves to a port of 127.0.0.1 that nothing listens on, a different one at each
// call. It is below the ports that Linux, from 32768, and macOS, from 49152, give to a socket
// that asks for any port, so that none of these gets it before the app listens.
const takenPorts = new Set();
async function freePort() {
  const port = 20000 + Math.floor(Math.random() * 12000);
  if (takenPorts.has(port)) return freePort();
  takenPorts.add(port);
  const free = await new Promise((resolve) => {
    const server = require('node:net').createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
  return free ? port : freePort();
}

// answers resolves to whether an app answers a GET on port.
const answers = (port) => new Promise((resolve) => {
  require('node:http').get(`http://127.0.0.1:${port}/`, (response) => {
    response.resume();
    resolve(true);
  }).on('error', () => resolve(false));
});

// appCheckout returns a checkout whose build plan has a serve row with command and the App
// address of port, with tool/serve.js and tests/app.test.js committed.
function appCheckout(port, command = `node tool/serve.js ${port}`) {
  const plan = PLAN({ serve: `| serve | \`${command}\` | none | none | none | none | x |` })
    .replace('Two deliverables.',
      `Two deliverables.\n\nApp address: \`http://127.0.0.1:${port}/\``);
  const dir = checkout(plan);
  write(dir, 'tool/serve.js', SERVE);
  write(dir, 'tests/app.test.js', APP_CHECK);
  sh(dir, 'add', '-A');
  sh(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'app');
  return dir;
}

test('run targeted and run locked start the app of the serve row, and stop it after',
  async () => {
    // Catches: a check that finds no app in a session with a Docker daemon, an address other
    // than the App address's host and port, and an app left running after the call.
    const port = await freePort();
    const dir = appCheckout(port);
    const daemon = await standIn();
    try {
      const got = call(dir, ['run', 'targeted', 'tests/app.test.js'], { env: daemon.env });
      assert.equal(got.status, 0, got.out);
      assert.equal(fs.readFileSync(path.join(dir, 'out/address.txt'), 'utf8'),
        `http://127.0.0.1:${port}/`);
      assert.equal(await answers(port), false);
      lockOf(dir, [{ checks: [{ criterion: 'ac-1', path: 'tests/app.test.js',
        command: 'node tool/runner.js tests/app.test.js' }] }]);
      const locked = call(dir, ['run', 'locked'], { env: daemon.env });
      assert.equal(locked.status, 0, locked.out);
      assert.equal(lastRecord(dir).checks[0].state, 'green');
      assert.equal(await answers(port), false);
    } finally {
      await daemon.close();
    }
  });

test('run targeted: the app also runs in the copy of the start commit, for the skipped tests',
  async () => {
    // Catches: a second run that finds no app, or the app of the changed code, so that a browser
    // test that was skipped before the work stays red.
    const port = await freePort();
    const dir = appCheckout(port);
    const start = commitFiles(dir, 'start', { 'tool/runner.js': "const fs = require('fs');\n" +
      "require('child_process').execFileSync(process.execPath, ['-e', " +
      "'fetch(process.env.QORY_APP_ADDRESS)' + '.then(() => {}, () => process.exit(1))']);\n" +
      "fs.mkdirSync('out', { recursive: true });\nfs.writeFileSync('out/junit.xml', '<testsuite>" +
      '<testcase name="old" file="tests/app.test.js"><skipped/></testcase></testsuite>\');\n' });
    commitFiles(dir, 'change', { 'src/b.js': 'exports.b = 1;\n' });
    ledgerAt(dir, start);
    const daemon = await standIn();
    try {
      const got = call(dir, ['run', 'targeted', 'tests/app.test.js'], { env: daemon.env });
      assert.equal(got.status, 0, got.out);
      assert.match(got.lines.at(-1), /: not run, 1 test skipped on the start commit too\.$/);
      assert.equal(await answers(port), false);
    } finally {
      await daemon.close();
    }
  });

test('run targeted: an app that needs a removed package starts on the start commit after the install',
  async () => {
    // Catches: an app that does not start in the copy, which is no first try with a result.
    const port = await freePort();
    const dir = appCheckout(port);
    const start = commitFiles(dir, 'start', { '.gitignore': '.qory/\nout/\nnode_modules/\n.venv/\n.env.local\n',
      'packages.txt': 'old\n', 'tool/install.js': INSTALLER, 'tool/serve.js': "require('fs')" +
        ".readFileSync('packages.txt', 'utf8').trim().split(' ').forEach((one) => " +
        `require('fs').readFileSync('node_modules/' + one));\n${SERVE}`,
      'tool/runner.js': "const fs = require('fs');\nfs.mkdirSync('out', { recursive: true });\n" +
        "fs.writeFileSync('out/junit.xml', '<testsuite><testcase name=\"old\" file=\"tests/app.test.js\">" +
        "<skipped/></testcase></testsuite>');\n" });
    write(dir, '.env.local', 'A=1\n');
    commitFiles(dir, 'change', { 'packages.txt': 'kept\n' });
    ledgerAt(dir, start);
    const home = fs.mkdtempSync(path.join(tmp, 'app-home-'));
    const plugin = composed.runHome(home, { install: 'node tool/install.js',
      start_artifacts: path.join(dir, '.qory/artifacts'), start_commits: [{ path: dir, commit: start }] });
    const daemon = await standIn();
    try {
      const run = (...more) => call(dir, ['run', 'targeted', 'tests/app.test.js', '--inputs',
        path.join(home, 'inputs.json'), ...more], { plugin, env: { ...daemon.env, QORY_RUN_ID: 'run_1',
        HOME: fs.mkdtempSync(path.join(tmp, 'app-user-')), FAKE_INSTALLED: path.join(home, 'installed') } });
      assert.match(run().lines.at(-1), /: not run, 1 test skipped on the start commit too\.$/);
      assert.match(run('--start').lines.at(-1), AFTER_INSTALL);
      assert.equal(await answers(port), false);
    } finally {
      await daemon.close();
    }
  });

test('run targeted: a file that the app changes, also as it stops, is put back', async () => {
  // Catches: a put-back before the app has ended, which the app then undoes.
  const port = await freePort();
  const dir = appCheckout(port);
  commitFiles(dir, 'app', { 'AGENTS.md': 'one\n', 'tool/serve.js': `${SERVE}` +
    "const add = (text) => require('fs').appendFileSync('AGENTS.md', text);\nadd('two\\n');\n" +
    "process.on('SIGTERM', () => { add('three\\n'); process.exit(0); });\n" });
  const daemon = await standIn();
  try {
    const got = call(dir, ['run', 'targeted', 'tests/app.test.js'], { env: daemon.env });
    assert.equal(got.status, 0, got.out);
    assert.ok(got.lines.includes('  "AGENTS.md"'), got.out);
    assert.equal(savedIn(dir, got, 'AGENTS.md'), 'one\ntwo\nthree\n');
    assert.equal(sh(dir, 'status', '--porcelain', 'AGENTS.md'), '');
  } finally {
    await daemon.close();
  }
});

test('run targeted uses an app that already answers, and stops on an app that does not start',
  async () => {
    // Catches: a run that stops on the app that the session started, and checks that run, and
    // count as failing, with no app.
    const port = await freePort();
    const dir = appCheckout(port);
    const daemon = await standIn();
    const app = childProcess.spawn(process.execPath, ['tool/serve.js', String(port)],
      { cwd: dir, stdio: 'ignore' });
    try {
      while (!await answers(port)) await new Promise((resolve) => { setTimeout(resolve, 50); });
      const got = call(dir, ['run', 'targeted', 'tests/app.test.js'], { env: daemon.env });
      assert.equal(got.status, 0, got.out);
      assert.equal(await answers(port), true);
    } finally {
      app.kill();
    }
    const broken = appCheckout(port, 'exit 1');
    try {
      const got = call(broken, ['run', 'targeted', 'tests/app.test.js'], { env: daemon.env });
      assert.equal(got.status, 3, got.out);
      assert.equal(got.lines[0], 'Make the app start with the serve command, then run ' +
        'targeted again.');
      assert.deepEqual(got.lines.slice(1, 3), [`  The app did not start at ` +
        `http://127.0.0.1:${port}/: the command exited with 1 before the address of the app ` +
        'returned a response.', `  Its output is in ${path.join(broken,
        '.qory/artifacts/.reports/preflight/serve.log')}.`]);
      assert.equal(fs.existsSync(path.join(broken, 'out/address.txt')), false);
    } finally {
      await daemon.close();
    }
  });

test('run starts no app in a session with no Docker daemon', async () => {
  // Catches: a run in Write acceptance checks, whose session has no Docker daemon, that starts
  // the app of the serve row and stops on an app that cannot start.
  // A DOCKER_HOST that names a plain file, which takes no connection, is no daemon either.
  const plain = path.join(tmp, 'plain-docker.sock');
  fs.writeFileSync(plain, '');
  const port = await freePort();
  for (const env of [NO_DAEMON, { ...NO_DAEMON, DOCKER_HOST: `unix://${plain}` }]) {
    const dir = appCheckout(port, 'exit 1');
    const got = call(dir, ['run', 'targeted', 'tests/app.test.js'], { env });
    assert.equal(got.status, 0, `${env.DOCKER_HOST}: ${got.out}`);
    assert.match(got.lines.at(-1), /: red, /, `${env.DOCKER_HOST}: ${got.out}`);
    assert.equal(fs.readFileSync(path.join(dir, 'out/address.txt'), 'utf8'), 'undefined',
      env.DOCKER_HOST);
    assert.equal(fs.existsSync(path.join(dir, '.qory/artifacts/.reports/preflight/serve.log')),
      false, env.DOCKER_HOST);
  }
});
