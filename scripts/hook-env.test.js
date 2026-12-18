// Tests of modules/core/hooks/hook-env.cjs, the environment of a runtime hook, and of the 13 hook
// commands of modules/core/settings/ as qory writes them. scripts/check.sh runs them.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { hookCommands } = require('./hook-commands.js');

const CORE = path.join(__dirname, '..', 'modules', 'core');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hook-env-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

let count = 0;
const next = () => path.join(tmp, `case-${count += 1}`);

// PROBE stands in for each adapter: it loads the environment as the adapters do, then prints
// its environment, that of a child process and the error of load as JSON.
const PROBE = `'use strict';
const failed = require('./hook-env.cjs').load(process.argv[2]
  ? { CLAUDE_PROJECT_DIR: process.argv[2] } : {});
const child = require('node:child_process').execFileSync(process.execPath,
  ['-e', 'process.stdout.write(JSON.stringify(process.env))'], { encoding: 'utf8' });
process.stdout.write(JSON.stringify({ hook: process.env, child: JSON.parse(child),
  failed: failed && String(failed) }));
`;

// The session's environment as Forager writes it at the start.
const SESSION = { QORY_RUN_ID: 'run-1', QORY_SESSION: '1', HOME: '/home/agent',
  PATH: '/usr/bin:/bin' };

// home returns a harness home with hook-env.cjs and the probe under each adapter's name in
// hooks/, and inputs.json with qory, when given. With session, it writes that object to
// session-env.json beside the home, and qory.session_env is its path.
function home({ qory, session } = {}) {
  const dir = next();
  fs.mkdirSync(path.join(dir, 'hooks'), { recursive: true });
  fs.copyFileSync(path.join(CORE, 'hooks', 'hook-env.cjs'),
    path.join(dir, 'hooks', 'hook-env.cjs'));
  for (const name of fs.readdirSync(path.join(CORE, 'hooks'))) {
    if (/^(end-gate|tool-guard|reports-guard)-[a-z]+\.cjs$/.test(name)) {
      fs.writeFileSync(path.join(dir, 'hooks', name), PROBE);
    }
  }
  let members = qory;
  if (session) {
    const file = `${dir}-session-env.json`;
    fs.writeFileSync(file, JSON.stringify(session), { mode: 0o600 });
    members = { run_id: 'run-1', ...qory, session_env: file };
  }
  if (members) fs.writeFileSync(path.join(dir, 'inputs.json'), JSON.stringify({ qory: members }));
  return dir;
}

// probe runs the probe of dir as a hook with env and returns its output, or the result of
// spawnSync when it fails.
function probe(dir, env, args = []) {
  const ran = childProcess.spawnSync(process.execPath,
    [path.join(dir, 'hooks', 'end-gate-codex.cjs'), ...args], { env, encoding: 'utf8' });
  return ran.status === 0 ? JSON.parse(ran.stdout) : ran;
}

test('a hook and its children get the session\'s environment file alone', () => {
  const dir = home({ session: SESSION });
  const out = probe(dir, { ...process.env, QORY_RUN_ID: 'run-other', SECRET: 'x',
    QORY_HARNESS_HOME: '/elsewhere' });
  const want = { ...SESSION, QORY_HARNESS_HOME: dir };
  assert.deepEqual(out.hook, want);
  // macOS adds __CF_USER_TEXT_ENCODING to the environment of a child of node.
  delete out.child.__CF_USER_TEXT_ENCODING;
  assert.deepEqual(out.child, want);
});

test('a hook runs outside a run, with an empty environment, unless both files load', () => {
  // A stale inputs.json that names a missing file is outside a run too.
  const stale = home({ session: SESSION });
  fs.rmSync(`${stale}-session-env.json`);
  for (const dir of [home(), home({ qory: { run_id: 'run-1' } }),
    home({ qory: { run_id: 'run-1', session_env: '' } }), stale]) {
    const out = probe(dir, { ...process.env, QORY_RUN_ID: 'run-1' });
    assert.deepEqual(out.hook, { QORY_HARNESS_HOME: dir });
    assert.equal(out.failed, null);
  }
});

test('an inputs.json or a session\'s environment file that is no JSON is an error of load', () => {
  const broken = home();
  fs.writeFileSync(path.join(broken, 'inputs.json'), '{');
  const session = home({ session: SESSION });
  fs.writeFileSync(`${session}-session-env.json`, '{');
  for (const dir of [broken, session]) {
    const out = probe(dir, { ...process.env, QORY_RUN_ID: 'run-1' });
    assert.deepEqual(out.hook, { QORY_HARNESS_HOME: dir });
    assert.match(out.failed, /^SyntaxError/);
  }
});

// written returns the hook commands as qory writes them for home: $QORY_NODE becomes node's
// path and $QORY_HARNESS_HOME the home's, as { file, command, args }.
function written(dir) {
  const swap = (text) => text.replaceAll('$QORY_NODE', process.execPath)
    .replaceAll('$QORY_HARNESS_HOME', dir);
  return hookCommands(path.join(CORE, 'settings')).map(({ file, command, args }) =>
    ({ file, command: swap(command), args: args && args.map(swap) }));
}

test('each of the 13 hook commands gives the hook the session\'s file alone', () => {
  const dir = home({ session: SESSION });
  const project = next();
  fs.mkdirSync(project);
  // The session's environment after the agent changed it: NODE_OPTIONS would load a file in
  // node before the hook runs.
  const env = { ...process.env, QORY_RUN_ID: 'run-1', SECRET: 'x',
    NODE_OPTIONS: `--require ${path.join(project, 'gone.cjs')}` };
  const commands = written(dir);
  assert.equal(commands.length, 13);
  for (const { file, command, args } of commands) {
    // Claude Code starts a command with args with no shell, and expands ${CLAUDE_PROJECT_DIR}.
    const ran = args
      ? childProcess.spawnSync(command, args.map((arg) =>
        arg.replace('${CLAUDE_PROJECT_DIR}', project)), { env, encoding: 'utf8' })
      : childProcess.spawnSync('/bin/sh', ['-c', command], { env, encoding: 'utf8' });
    assert.equal(ran.status, 0, `${file}: ${command}\n${ran.stderr}`);
    const want = { ...SESSION, QORY_HARNESS_HOME: dir,
      ...(args ? { CLAUDE_PROJECT_DIR: project } : {}) };
    assert.deepEqual(JSON.parse(ran.stdout).hook, want, `${file}: ${command}`);
  }
});
