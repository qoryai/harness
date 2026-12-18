// Tests of scripts/hook-commands.js, the checks of the hook commands. scripts/check.sh runs them.
// The tests that need shellcheck skip when it is not installed, except when the environment
// variable CI is set: there, a missing shellcheck fails them, as it fails scripts/check.sh.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const hooks = require('./hook-commands.js');

const CORE = path.join(__dirname, '..', 'modules', 'core');
const SCRIPT = path.join(__dirname, 'hook-commands.js');
const SHELLCHECK = hooks.hasShellcheck();
// Run a test that needs shellcheck when it is installed, and always on CI.
const withShellcheck = { skip: !SHELLCHECK && !process.env.CI ? 'shellcheck is not installed' : false };

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hook-commands-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

let count = 0;
const next = () => path.join(tmp, `case-${count += 1}`);

// copyCore copies settings/ and hooks/ of modules/core to a new folder and returns it.
function copyCore() {
  const dir = next();
  for (const folder of ['settings', 'hooks']) {
    fs.cpSync(path.join(CORE, folder), path.join(dir, folder), { recursive: true });
  }
  return dir;
}

// The same command, with a quoted variable and with an unquoted one.
const GOOD = 'case "$QORY_RUN_ID" in \'\') ;; *) /usr/bin/env node ' +
  '"$QORY_HARNESS_HOME/hooks/tool-guard-claude.cjs" ;; esac';
const BAD = GOOD.replace('"$QORY_HARNESS_HOME/hooks/tool-guard-claude.cjs"',
  '$QORY_HARNESS_HOME/hooks/tool-guard-claude.cjs');

// cli runs scripts/hook-commands.js on core with env added to the environment of this test.
function cli(core, env = {}) {
  const ran = childProcess.spawnSync(process.execPath, [SCRIPT, core], {
    env: { ...process.env, CI: '', ...env }, encoding: 'utf8', timeout: 120000 });
  return { status: ran.status, out: `${ran.stdout}${ran.stderr}` };
}

test('the fragments register 13 hook commands: claude 3, codex 3, copilot 2, cursor 3, gemini 2', () => {
  const found = hooks.hookCommands(path.join(CORE, 'settings'));
  const per = {};
  for (const { file } of found) per[file.split('/')[0]] = (per[file.split('/')[0]] || 0) + 1;
  assert.deepEqual(per, { claude: 3, codex: 3, copilot: 2, cursor: 3, gemini: 2 });
  assert.equal(found.length, 13);
});

test('each runtime starts node with an empty environment: Claude Code with no shell', () => {
  const forms = hooks.hookCommands(path.join(CORE, 'settings')).map(({ file, command, args }) =>
    (args ? [file, command, ...args] : [file, command]));
  const node = (script) => `/usr/bin/env -i "$QORY_NODE" "$QORY_HARNESS_HOME/hooks/${script}"`;
  const claude = (script) => ['claude/settings.json', '/usr/bin/env', '-i', '$QORY_NODE',
    `$QORY_HARNESS_HOME/hooks/${script}`, '${CLAUDE_PROJECT_DIR}'];
  const fallback = '/usr/bin/env -i /bin/sh -c \'echo "Report this error in your output: the ' +
    'tool guard did not run." >&2; exit 2\'';
  assert.deepEqual(forms, [
    claude('tool-guard-claude.cjs'), claude('tool-guard-claude.cjs'), claude('end-gate-claude.cjs'),
    ['codex/config.toml', node('end-gate-codex.cjs')],
    ['codex/config.toml', `case "$QORY_RUN_ID" in '') ;; *) ${node('tool-guard-codex.cjs')} || ` +
      `${fallback} ;; esac`],
    ['codex/config.toml', node('tool-guard-codex.cjs')],
    ['copilot/hooks.json', node('reports-guard-copilot.cjs')],
    ['copilot/hooks.json', node('end-gate-copilot.cjs')],
    ['cursor/hooks.json', node('reports-guard-cursor.cjs')],
    ['cursor/hooks.json', node('reports-guard-cursor.cjs')],
    ['cursor/hooks.json', node('end-gate-cursor.cjs')],
    ['gemini/settings.json', node('reports-guard-gemini.cjs')],
    ['gemini/settings.json', node('end-gate-gemini.cjs')],
  ]);
});

test('a command with args fails with a program that is no absolute path', () => {
  assert.deepEqual(hooks.checkExec([{ file: 'claude/settings.json', command: '/usr/bin/env',
    args: ['-i', '$QORY_NODE'] }]), []);
  assert.deepEqual(hooks.checkExec([{ file: 'claude/settings.json', command: 'env',
    args: ['-i', 1] }]), ['claude/settings.json: name the program env by its absolute path.',
    'claude/settings.json: make each element of args of env a string.']);
});

test('the 13 hook commands and the hook files pass the checks', () => {
  const { findings } = hooks.check(CORE, { required: Boolean(process.env.CI) });
  assert.deepEqual(findings, []);
});

test('a command named without a path, which a function of the environment replaces, fails', () => {
  const found = (command) => hooks.checkCommandNames([{ file: 'claude/settings.json', command }])
    .map((one) => one.split('\n')[0]);
  assert.deepEqual(found('[ -z "$QORY_RUN_ID" ] || /usr/bin/env node "$H/a.cjs"'),
    ['claude/settings.json: name the command [ by its path, or use case.']);
  assert.deepEqual(found('/usr/bin/env node "$H/a.cjs" || { echo x >&2; exit 2; }'),
    ['claude/settings.json: name the command echo by its path, or use case.',
      'claude/settings.json: name the command exit by its path, or use case.']);
  assert.deepEqual(found('test -n "$X" && node "$H/a.cjs"'),
    ['claude/settings.json: name the command test by its path, or use case.',
      'claude/settings.json: name the command node by its path, or use case.']);
  // A variable setting before the command is no command name: the command after it counts.
  assert.deepEqual(found('X=/a echo x'),
    ['claude/settings.json: name the command echo by its path, or use case.']);
  assert.deepEqual(found('X=1 /usr/bin/env node "$H/a.cjs"'), []);
  // case, a path, and the text of a shell that starts with no variable of the environment pass.
  assert.deepEqual(found(GOOD), []);
  assert.deepEqual(found(`${GOOD.replace(' ;; esac', '')} || /usr/bin/env -i /bin/sh -c ` +
    '\'echo x >&2; exit 2\' ;; esac'), []);
  // The registered commands pass.
  assert.deepEqual(hooks.checkCommandNames(hooks.hookCommands(path.join(CORE, 'settings'))), []);
});

test('a command with a syntax error fails sh -n and bash -n, with no shellcheck', () => {
  const findings = hooks.checkCommands([{ file: 'claude/settings.json',
    command: '[ -z "$QORY_RUN_ID" ] ||' }], { shellcheck: false });
  assert.equal(findings.length, 2, findings.join('\n'));
  assert.match(findings[0], /^claude\/settings\.json #1: sh -n fails\./);
  assert.match(findings[1], /^claude\/settings\.json #1: bash -n fails\./);
  assert.deepEqual(hooks.checkCommands([{ file: 'claude/settings.json', command: GOOD }],
    { shellcheck: false }), []);
});

test('shellcheck fails a command with an unquoted variable, and passes the same command quoted',
  withShellcheck, () => {
    assert.deepEqual(hooks.checkCommands([{ file: 'claude/settings.json', command: GOOD }],
      { shellcheck: true }), []);
    const findings = hooks.checkCommands([{ file: 'claude/settings.json', command: BAD }],
      { shellcheck: true });
    assert.equal(findings.length, 2, findings.join('\n'));
    assert.match(findings[0], /^claude\/settings\.json #1: shellcheck -s sh fails\./);
    assert.match(findings[0], /SC2086/);
    // shellcheck reads each command as sh and as bash.
    assert.deepEqual(findings.map((one) => one.split('\n')[0].replace(/^[^:]*: /, '')),
      ['shellcheck -s sh fails.', 'shellcheck -s bash fails.']);
  });

test('node --check fails a hook file with a syntax error and a command of a missing file', () => {
  const dir = next();
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'good.cjs'), "'use strict';\nconsole.log(1);\n");
  fs.writeFileSync(path.join(dir, 'bad.cjs'), 'const = ;\n');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'const = ;\n');
  const commands = [{ file: 'claude/settings.json', command: 'node "$QORY_HARNESS_HOME/hooks/good.cjs"' },
    { file: 'codex/config.toml', command: 'node "$QORY_HARNESS_HOME/hooks/gone.cjs"' },
    { file: 'claude/settings.json', command: '/usr/bin/env',
      args: ['-i', '$QORY_NODE', '$QORY_HARNESS_HOME/hooks/good.cjs'] },
    { file: 'claude/settings.json', command: '/usr/bin/env',
      args: ['-i', '$QORY_NODE', '$QORY_HARNESS_HOME/hooks/lost.cjs'] }];
  const findings = hooks.checkHookFiles(dir, commands);
  assert.equal(findings.length, 3, findings.join('\n'));
  assert.equal(findings[0], 'codex/config.toml: the command runs hooks/gone.cjs, which is missing.');
  assert.equal(findings[1],
    'claude/settings.json: the command runs hooks/lost.cjs, which is missing.');
  assert.match(findings[2], /^hooks\/bad\.cjs: node --check fails\./);
});

test('the checks read the fragments of each module', () => {
  // A second module with a TOML fragment of a runtime that has no adapter: its command runs a
  // hook file of core.
  const extra = next();
  const name = path.basename(extra);
  fs.mkdirSync(path.join(extra, 'settings', 'other'), { recursive: true });
  fs.writeFileSync(path.join(extra, 'settings', 'other', 'hooks.toml'),
    `[[hooks]]\ncommand = ${JSON.stringify(GOOD)}\n`);
  const { commands, findings } = hooks.check([CORE, extra], { required: false });
  assert.equal(commands.length, 14);
  assert.deepEqual(commands.filter((one) => one.file.startsWith(`${name}/`)),
    [{ file: `${name}/settings/other/hooks.toml`, command: GOOD }]);
  assert.ok(commands.some((one) => one.file === 'core/settings/gemini/settings.json'));
  assert.deepEqual(findings, []);
  // A command of that module that runs a hook file which no module has is a finding.
  fs.writeFileSync(path.join(extra, 'settings', 'other', 'hooks.toml'),
    `command = ${JSON.stringify(GOOD.replace('tool-guard-claude', 'tool-guard-other'))}\n`);
  assert.deepEqual(hooks.check([CORE, extra], { required: false }).findings,
    [`${name}/settings/other/hooks.toml: the command runs hooks/tool-guard-other.cjs, which is ` +
      'missing.']);
});

test('a runtime folder that is a link to a folder is read, and its commands are checked', () => {
  const extra = next();
  const name = path.basename(extra);
  const target = path.join(extra, 'claude-settings');
  fs.mkdirSync(target, { recursive: true });
  fs.mkdirSync(path.join(extra, 'settings'));
  fs.symlinkSync(target, path.join(extra, 'settings', 'claude'));
  const command = GOOD.replace('tool-guard-claude', 'tool-guard-linked');
  fs.writeFileSync(path.join(target, 'settings.json'),
    JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command }] }] } }));
  const { commands, findings } = hooks.check([CORE, extra], { required: false });
  assert.deepEqual(commands.filter((one) => one.file.startsWith(`${name}/`)),
    [{ file: `${name}/settings/claude/settings.json`, command }]);
  assert.deepEqual(findings, [`${name}/settings/claude/settings.json: the command runs ` +
    'hooks/tool-guard-linked.cjs, which is missing.']);
});

test('a hidden settings file is skipped, and a file or folder that is no fragment is a finding',
  () => {
    const core = copyCore();
    const claude = path.join(core, 'settings', 'claude');
    fs.writeFileSync(path.join(claude, '.DS_Store'), '\0\x01binary');
    assert.deepEqual(hooks.check(core, { required: false }).findings, []);
    fs.writeFileSync(path.join(claude, 'notes.txt'), 'some notes\n');
    fs.mkdirSync(path.join(claude, 'old'));
    const { commands, findings } = hooks.check(core, { required: false });
    assert.equal(commands.length, 13);
    assert.deepEqual(findings, ['claude/notes.txt: not a JSON or TOML file of hooks.',
      'claude/old: not a JSON or TOML file of hooks.']);
    const ran = cli(core);
    assert.equal(ran.status, 1, ran.out);
    assert.match(ran.out, /^claude\/notes\.txt: not a JSON or TOML file of hooks\.$/m);
    assert.doesNotMatch(ran.out, /SyntaxError|EISDIR|    at /);
  });

test('the script exits 0 on the real folder and 1 on a fragment with an unquoted variable',
  withShellcheck, () => {
    const real = cli(CORE);
    assert.equal(real.status, 0, real.out);
    assert.match(real.out, /^13 hook commands pass the checks\.$/m);
    // The same copy of core, with the variable of one command of each fragment of a shell
    // runtime unquoted.
    const files = ['codex/config.toml', 'copilot/hooks.json', 'cursor/hooks.json',
      'gemini/settings.json'];
    for (const file of files) {
      const core = copyCore();
      const target = path.join(core, 'settings', file);
      const text = fs.readFileSync(target, 'utf8');
      const mutated = text.replace(/\\"\$QORY_HARNESS_HOME\/hooks\/([a-z-]+\.cjs)\\"/,
        '$$QORY_HARNESS_HOME/hooks/$1');
      assert.notEqual(mutated, text, file);
      fs.writeFileSync(target, mutated);
      const ran = cli(core);
      assert.equal(ran.status, 1, `${file}: ${ran.out}`);
      assert.match(ran.out, /shellcheck -s sh fails\./, file);
      assert.match(ran.out, /SC2086/, file);
    }
  });

test('the script exits 1 on a Claude Code command whose program has no path', () => {
  const core = copyCore();
  const target = path.join(core, 'settings', 'claude', 'settings.json');
  fs.writeFileSync(target, fs.readFileSync(target, 'utf8')
    .replace('"command": "/usr/bin/env"', '"command": "env"'));
  const ran = cli(core);
  assert.equal(ran.status, 1, ran.out);
  assert.match(ran.out, /^claude\/settings\.json: name the program env by its absolute path\.$/m);
});

test('the script fails on a missing shellcheck when CI is set, and skips it when not', () => {
  // A PATH with sh and bash only. node is started by its full path.
  const bin = next();
  fs.mkdirSync(bin);
  for (const name of ['sh', 'bash']) {
    const found = childProcess.execFileSync('/bin/sh', ['-c', `command -v ${name}`],
      { encoding: 'utf8' }).trim();
    fs.symlinkSync(found, path.join(bin, name));
  }
  const skipped = cli(CORE, { PATH: bin });
  assert.equal(skipped.status, 0, skipped.out);
  assert.match(skipped.out, /^SKIP {2}shellcheck is not installed\./m);
  const required = cli(CORE, { PATH: bin, CI: 'true' });
  assert.equal(required.status, 1, required.out);
  assert.match(required.out, /^shellcheck is not installed\./m);
});
