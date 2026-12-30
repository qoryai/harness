// Tests of the guard of a run's tool calls, modules/core/hooks/tool-guard.cjs, with the hook
// input of Claude Code and of Codex. The Codex inputs are those that Codex 0.167.2 wrote to a
// PreToolUse hook in a probe run: session_id, turn_id, cwd, tool_name and tool_input, and no
// agent_id in the main session. scripts/check.sh runs them.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { text } = require('node:stream/consumers');
const test = require('node:test');

const MODULES = path.join(__dirname, '../modules');
const HOOKS = path.join(MODULES, 'core', 'hooks');
const lockCache = require(path.join(MODULES, 'core', 'skills', 'running-a-workflow', 'lib',
  'lock-cache.cjs'));
const TESTDATA = path.join(MODULES, 'software-factory/testdata');
const guardModule = require(path.join(HOOKS, 'tool-guard.cjs'));
const { CHECK_MS, clearCache } = require(path.join(HOOKS, 'end-gate.cjs'));
const { QORY_READ_MS } = require(path.join(MODULES, 'core', 'skills', 'running-a-workflow',
  'lib', 'base.cjs'));
// The start of the deny of reports-guard.cjs for a shell command that writes into .reports/,
// and the end of the one for a program whose writes the guard cannot read, before and after
// the name of the program.
const reportsGuard = require(path.join(HOOKS, 'reports-guard.cjs'));
const SHELL_START = reportsGuard.shellWriteReason('\0').split('\0')[0];
const OPAQUE_END = reportsGuard.shellOpaqueReason('\0').split('\0')[1];
const { lockedFiles, patchPaths, budget, writesOf } = guardModule;
const { shSpawn } = require('./sh-fakes.js');
// The runtime adapters, by the name that a test passes as runtime. A call with no runtime, or
// with a runtime that has no adapter, reads the tools of both runtimes and has no agent names.
const ADAPTERS = { claude: require(path.join(HOOKS, 'runtime-claude.cjs')),
  codex: require(path.join(HOOKS, 'runtime-codex.cjs')) };
const NO_ROUTE = { ...ADAPTERS.claude, agentName: () => null };
const adapterOf = (runtime) => ADAPTERS[runtime] || NO_ROUTE;

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tool-guard-test-')));
// The folders of the checks go a few at a time: some hold 50,000 files, and the removal of a
// folder is a series of calls that waits for the disk.
test.after(async () => {
  await pooled(fs.readdirSync(tmp).map((name) => () => fs.promises.rm(path.join(tmp, name),
    { recursive: true, force: true })));
  fs.rmSync(tmp, { recursive: true, force: true });
});

// The artifact folder of a run, which no test makes, so that a /tmp/qory-artifacts that
// another run left on this machine changes no test.
const RUN_FOLDER = path.join(tmp, 'qory-artifacts');
// viaSh starts each fake qory in tmp through /bin/sh; see scripts/sh-fakes.js. A test that
// sets spawn replaces it.
const viaSh = shSpawn(tmp);
const decide = (args) => guardModule.decide({ runFolder: RUN_FOLDER, spawn: viaSh, ...args,
  adapter: adapterOf(args.runtime) });

let folders = 0;
const next = (name) => path.join(tmp, `${name}-${++folders}`);
const composed = require('./composed-home.js');
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

const CHECK_PATH = 'checks/corrected-reply.check.ts';
const CHECK_TEXT = "expect(reply('order-12')).toContain('8:00 to 20:00');\n";

// A working folder, the top folder of a new repository, with the locked check.
function working() {
  const dir = next('work');
  fs.mkdirSync(path.join(dir, path.dirname(CHECK_PATH)), { recursive: true });
  childProcess.execFileSync('git', ['init', '-q', dir]);
  fs.writeFileSync(path.join(dir, CHECK_PATH), CHECK_TEXT);
  return dir;
}

const WORK = working();
const LOCKED = path.join(WORK, CHECK_PATH);
// The lock as lockedFiles returns it: one listed file.
const locked = () => ({ what: 'acceptance-lock version 1', files: [LOCKED] });
const RUN = { QORY_RUN_ID: 'run-1', HOME: os.homedir() };

// HANG_MS kills a child that should end in about a second: only a hang takes 30 s.
const HANG_MS = 30000;

// cpuMs returns the CPU time of this process in ms, which a wait for a busy processor does not add.
const cpuMs = () => (process.cpuUsage().user + process.cpuUsage().system) / 1000;

// leastTimes returns the least CPU ms of each work over 3 rounds.
function leastTimes(works) {
  const least = works.map(() => Infinity);
  for (let round = 0; round < 3; round += 1) {
    works.forEach((work, at) => {
      const begun = cpuMs();
      work();
      least[at] = Math.min(least[at], cpuMs() - begun);
    });
  }
  return least;
}

// linearTime asserts that make(1) costs under 8 times make(1 / 4), both above make(0): 4 times
// is linear and 16 times is square. Each of 5 rounds times the three works one after another,
// on the same kind of processor, and one round under 8 times passes: a busy runner slows a
// round, while a square cost is 16 times in each.
function linearTime(label, make) {
  const works = [make(0), make(1 / 4), make(1)];
  const rounds = [];
  for (let round = 0; round < 5; round += 1) {
    const [base, part, all] = works.map((work) => {
      const begun = cpuMs();
      work();
      return cpuMs() - begun;
    });
    if (all - base < 8 * Math.max(part - base, 1)) return;
    rounds.push(`${base}, ${part}, ${all}`);
  }
  assert.fail(`${label}: ${rounds.join('; ')} ms`);
}

// sized returns count times scale, at least 1.
const sized = (count, scale) => Math.max(1, Math.round(count * scale));

// claude returns the input of Claude Code for a call of tool with args, from the main
// session, or from an agent when agent is set.
const claude = (tool, args, agent) => ({ session_id: 's-1', transcript_path: '/t.jsonl',
  cwd: WORK, permission_mode: 'dontAsk', hook_event_name: 'PreToolUse', tool_name: tool,
  tool_input: args, tool_use_id: 'toolu_1',
  ...(agent ? { agent_id: 'a4d2c8f1e0b3a297', agent_type: agent } : {}) });

// The tools that start an agent on Codex, by model, the last with an invented namespace, and a
// tool of an MCP server that is none.
const CODEX_STARTS = ['spawn_agent', 'collaborationspawn_agent', 'examplespawn_agent'];
const MCP_SPAWN = 'mcp__other__spawn_agent';
// codex returns the input of Codex for a call of tool with args, as the probe recorded it,
// from the main session, or from an agent when agent is set.
const codex = (tool, args, agent) => ({ session_id: '01a1df95-ebfe-71e0-8775-8259849b8df7',
  turn_id: '01a1df95-ec0f-7552-a2a5-89bd7dc09238', transcript_path: '/home/agent/r.jsonl',
  cwd: WORK, hook_event_name: 'PreToolUse', model: 'gpt-5.5',
  permission_mode: 'bypassPermissions', tool_name: tool, tool_input: args,
  tool_use_id: 'call1', ...(agent ? { agent_id: '01a1df95-0000', agent_type: agent } : {}) });

const patch = (file) => ({ command: `*** Begin Patch\n*** Add File: ${file}\n+from apply_patch\n` +
  '*** End Patch\n' });

const guard = (input, env = RUN) => decide({ input, env, locked, root: WORK });

// firstLine checks that reason starts with start and that its first line has at most 100
// characters, and returns reason.
function firstLine(reason, start) {
  assert.equal(typeof reason, 'string', 'the call is denied');
  assert.ok(reason.startsWith(start), reason);
  assert.ok(reason.split('\n')[0].length <= 100, reason);
  return reason;
}

test('an edit from the main session is denied, on Claude Code and on Codex', () => {
  const file = path.join(WORK, 'src', 'reply.ts');
  for (const tool of ['Write', 'Edit', 'MultiEdit']) {
    firstLine(guard(claude(tool, { file_path: file, content: 'x' })), 'Start an agent to change');
  }
  firstLine(guard(claude('NotebookEdit', { notebook_path: path.join(WORK, 'a.ipynb') })),
    'Start an agent to change');
  firstLine(guard(codex('apply_patch', patch('src/reply.ts'))), 'Start an agent to change');
  // The same writes from an agent pass.
  assert.equal(guard(claude('Write', { file_path: file, content: 'x' }, 'implementer')), null);
  assert.equal(guard(codex('apply_patch', patch('src/reply.ts'), 'default')), null);
  // The main session writes in the artifact folder, such as points.json.
  const artifacts = path.join(WORK, '.qory', 'artifacts');
  assert.equal(guard(claude('Write', { file_path: path.join(artifacts, 'points.json') })), null);
  assert.equal(guard(codex('apply_patch', patch('.qory/artifacts/points.json'))), null);
  // The build planner writes its plan there, and the criteria copy when it rewords a
  // criterion that blocks the plan (workflow-plan-implementation, "A criterion that the planner
  // rewords").
  for (const name of ['build-plan.md', 'acceptance-criteria.json']) {
    assert.equal(guard(claude('Write', { file_path: path.join(artifacts, name), content: 'x' },
      'harness:build-planner')), null);
    assert.equal(guard(claude('Edit', { file_path: path.join(artifacts, name), old_string: 'a',
      new_string: 'b' }, 'harness:build-planner')), null);
  }
  // A shell command of the main session is no edit.
  assert.equal(guard(claude('Bash', { command: 'echo x > src/reply.ts' })), null);
});

test('a write to a locked path is denied, on Claude Code and on Codex', () => {
  const start = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  for (const agent of [undefined, 'implementer']) {
    firstLine(guard(claude('Edit', { file_path: LOCKED, old_string: 'a', new_string: 'b' }, agent)),
      start);
    firstLine(guard(codex('apply_patch', patch(CHECK_PATH), agent)), start);
  }
  // A shell command whose text contains the path and writes it.
  for (const command of [`echo x > ${CHECK_PATH}`, `echo x >> ./${CHECK_PATH}`,
    `echo x >${CHECK_PATH}`, `echo x>${CHECK_PATH}`, `echo x>>${LOCKED}`,
    `echo x | tee ${LOCKED}`, `sed -i 's/a/b/' ${CHECK_PATH}`, `rm -f ${CHECK_PATH}`,
    `cd src && cp a.ts ${LOCKED}`, `git rm ${CHECK_PATH}`, `git mv ${CHECK_PATH} b.ts`,
    `git checkout -- ${CHECK_PATH}`, `git restore --source HEAD~1 ${CHECK_PATH}`,
    `git -C . checkout -- ${CHECK_PATH}`, `git -c core.pager=cat --no-pager rm ${CHECK_PATH}`,
    `git --work-tree=. restore ${CHECK_PATH}`, `git restore --staged --worktree ${CHECK_PATH}`,
    `git restore -SW ${CHECK_PATH}`, `git restore --staged --work ${CHECK_PATH}`,
    `git restore --staged --w ${CHECK_PATH}`, `git -C . -c x=1 rm ${CHECK_PATH}`,
    `sh -c 'rm ${CHECK_PATH}'`, `bash -c "mv a ${CHECK_PATH}"`, `sh -c 'cp a ${CHECK_PATH}'`,
    `bash -lc "tee ${CHECK_PATH}"`, `sh -c 'echo x > ${CHECK_PATH}'`,
    `sh -c "bash -c 'rm ${CHECK_PATH}'"`, `/bin/zsh -ec 'cd src; cp a.ts ${LOCKED}'`,
    `bash -o pipefail -c 'rm ${CHECK_PATH}'`, `bash -O extglob --login -c "tee ${CHECK_PATH}"`]) {
    firstLine(guard(claude('Bash', { command }, 'implementer')), start);
    firstLine(guard(codex('Bash', { command })), start);
  }
  // Reads of the locked file pass.
  for (const command of [`cat ${CHECK_PATH}`,
    `grep -n reply ${CHECK_PATH} > /tmp/out.txt`, 'echo x > checks/other.check.ts',
    `git restore --staged ${CHECK_PATH}`, `git -C . restore -S ${CHECK_PATH}`,
    `sh -c 'ls ${CHECK_PATH}'`]) {
    assert.equal(guard(claude('Bash', { command }, 'implementer')), null, command);
    assert.equal(guard(codex('Bash', { command })), null, command);
  }
  // A write whose path the text does not contain passes: lock --verify keeps the lock.
  const command = 'D=checks; echo x > ${D}/corrected-reply.check.ts';
  assert.equal(guard(codex('Bash', { command })), null);
});

test('a write behind a prefix, in a group, of a folder above or by another path is denied',
  () => {
    const start = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
    const file = CHECK_PATH;
    for (const command of [`env cp a ${file}`, `env -u X FOO=1 tee ${file}`,
      `command cp a ${file}`, `timeout 5 cp a ${file}`, `timeout -s KILL 5 rm ${file}`,
      `nice -n 5 tee ${file}`, `nice cp a ${file}`, `exec rm ${file}`, `sudo -u root rm ${file}`,
      `FOO=1 env BAR=2 nice rm ${file}`, `( cp a ${file} )`, `{ cp a ${file}; }`,
      `if true; then rm ${file}; fi`, `echo $(rm ${file})`, `echo \`rm ${file}\``,
      'rm -rf checks', 'mv checks old', 'git rm -r checks', 'git checkout .',
      'git checkout -- checks', 'git restore checks', 'git restore --source HEAD~1 .',
      'cp a checks//corrected-reply.check.ts',
      'cp a ./checks/../checks/corrected-reply.check.ts',
      'echo x > ./src/../checks/corrected-reply.check.ts', `echo x >| ${file}`,
      `echo x>|${file}`, `nohup rm ${file}`, `time rm ${file}`, `time -p rm ${file}`,
      `stdbuf -oL tee ${file}`, `stdbuf -o L tee ${file}`, `ls | xargs rm ${file}`,
      `xargs -n 1 -I {} cp {} ${file}`, `doas -u root rm ${file}`, `ionice -c 3 rm ${file}`,
      `busybox rm ${file}`, `nohup nice -n 5 busybox cp a ${file}`,
      // time writes the file of -o, and sudo -e edits the files after it.
      `time -o ${file} true`, `/usr/bin/time -o ${file} true`,
      `command time --output=${file} true`, `time -a -o ${file} true`, `time -ao ${file} true`,
      `time -o${file} true`, `time --output ${file} true`, `env time -f %e -o '${file}' true`,
      `sudo -e ${file}`, `sudo --edit ${file}`, `sudo -u root -e ${file}`,
      `sudoedit ${file}`, `/usr/bin/sudoedit -u root ${file}`]) {
      firstLine(guard(claude('Bash', { command }, 'implementer')), start);
      firstLine(guard(codex('Bash', { command })), start);
    }
    for (const command of ['cp -r checks /tmp/checks-copy', 'rm -rf src', 'mv src/a.ts src/b.ts',
      'git -C . rm src/other.ts', 'rm -rf checks-old', 'env ls checks', 'mkdir -p checks/new',
      'timeout 5 grep -r x checks', 'git checkout main', 'git checkout -b fix-x',
      'git restore --staged checks', 'time -o src/time.txt cat checks/a.ts',
      'time -f %e -o /dev/null ls checks', 'sudo -u root cat checks/a.ts']) {
      assert.equal(guard(claude('Bash', { command }, 'implementer')), null, command);
    }
  });

test('a command name with quotes or backslashes is read as the shell reads it', () => {
  const locked = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  const built = 'Leave .qory/build/ as it is: the tool guard keeps the cache of the lock there.';
  for (const command of [`\\cp /dev/null ${CHECK_PATH}`, `c\\p /dev/null ${CHECK_PATH}`,
    `"c"p /dev/null ${CHECK_PATH}`, `c''p /dev/null ${CHECK_PATH}`, `$'cp' /dev/null ${CHECK_PATH}`,
    `"rm" ${CHECK_PATH}`, `env \\rm ${CHECK_PATH}`, `\\sh -c 'rm ${CHECK_PATH}'`,
    `"ba"sh -c 'rm ${CHECK_PATH}'`]) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  for (const command of ['\\cp /tmp/z .qory/build/lock-cache/cache.json', '\\rm -rf .qory/build']) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), built);
  }
  firstLine(guard(codex('Bash', { command: '\\chmod -R a-w .qory/build' }, 'implementer')),
    'Leave the mode and owner of .qory/ and the folders above it as they are.');
});

test('a path is read through its links before each .., as the system reads it', () => {
  const locked = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  const outside = next('outside');
  fs.mkdirSync(path.join(outside, 'd'), { recursive: true });
  const made = ['checks/x', 'l4', 'lf4', 'dl4', 'dirl4'].map((one) => path.join(WORK, one));
  fs.mkdirSync(made[0]);
  fs.symlinkSync('checks/x', made[1]);
  fs.symlinkSync(CHECK_PATH, made[2]);
  fs.symlinkSync(path.join(outside, 'missing'), made[3]);
  fs.symlinkSync(path.join(outside, 'd'), made[4]);
  try {
    for (const command of ['echo y > l4/../corrected-reply.check.ts', 'echo y > lf4',
      'rm l4/../corrected-reply.check.ts']) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
    }
    firstLine(guard(claude('Write', { file_path: `${WORK}/l4/../corrected-reply.check.ts`,
      content: 'x' }, 'implementer')), locked);
    firstLine(guard(codex('Bash', { command: 'mkdir -p checks/y && ln -s checks/y l5 && ' +
      'echo y > l5/../corrected-reply.check.ts' }, 'implementer')),
    'Write the path without a .. after a folder that does not exist yet');
  } finally {
    for (const one of made.slice(1)) fs.rmSync(one, { force: true });
    fs.rmSync(made[0], { recursive: true, force: true });
  }
});

test('a command whose writes the guard does not read is denied when it reaches a locked file',
  () => {
    const opaque = 'Run `checks.cjs run targeted <file>` or `checks.cjs run locked` alone; ' +
      'read with `cat <file>`.';
    // The first line names the forms that pass, and the next line the command and the file.
    const reason = firstLine(guard(codex('Bash', { command: `npx vitest run ${CHECK_PATH}` },
      'implementer')), opaque);
    assert.equal(reason.split('\n')[0], opaque);
    assert.equal(reason.split('\n')[1], 'The guard cannot tell what npx writes, and the call ' +
      `contains corrected-reply.check.ts, which reaches ${CHECK_PATH}.`);
    const file = CHECK_PATH;
    for (const command of [`node -e "require('fs').writeFileSync('${file}', 'x')"`,
      `python3 -c "open('${file}', 'w')"`, `bash -c rm\\ ${file}`, `printf 'rm ${file}' | bash`,
      `curl -o ${file} https://example.com/x`, 'tar -xf a.tar checks', 'node x.js checks/',
      `cd checks && node -e "require('fs').rmSync('corrected-reply.check.ts')"`,
      'node x.js checks/*.ts', `npm run check -- ${file}`, `X=1 git -c a=b log ${file}`,
      `python3 <<'EOF'\nopen('${file}', 'w')\nEOF`, `make -C checks`, `\\node -e "rm('${file}')"`,
      `find checks -name x -exec node {} \\;`]) {
      const reason = guard(codex('Bash', { command }, 'implementer'));
      assert.ok(typeof reason === 'string' && [opaque, 'Leave the locked file as it is']
        .some((one) => reason.startsWith(one)), `${command}: ${reason}`);
    }
    firstLine(guard(codex('Bash', { command: "node -e \"fs.writeFileSync('.qory/build/x." +
      "json', '{}')\"" }, 'implementer')), 'Leave .qory/build/ as it is');
    for (const command of ['node -e "console.log(1)"', 'npm test', 'npm run build',
      'python3 -c "print(1)"', 'curl -o /tmp/x https://example.com', `sed -n 1,20p ${file}`,
      `git restore --staged ${file}`, `grep -n x ${file}`, "find checks -name '*.ts'",
      `sh -c 'ls ${file}'`, 'make build', 'git status',
      'git status --porcelain --untracked-files=all', 'git diff --name-only --no-renames 1a2b3c4',
      `if grep -q x ${file}; then echo y; fi`,
      `for f in checks/*; do echo "$f"; done`, `cat ${file} | wc -l`,
      // The working folder and the folders above it run over the whole folder, as a command
      // with no path does.
      'tar -xf a.tar -C .', 'npx eslint .', `node x.js ${WORK}`, 'node x.js ..', 'ls -la /']) {
      assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
    }
    // Each step of the skills that runs the checks passes with a file locked. In this env the
    // path of the script leads nowhere, so a run targeted of a locked file stays opaque.
    const checks = '$QORY_HARNESS_HOME/claude/plugin/skills/running-a-workflow/checks.cjs';
    for (const step of ['run locked', 'run locked ac-1 ac-2', 'run targeted src/reply.test.ts',
      'run lint', 'run types', 'run build', 'scope 3', 'freeze 3', 'diff --from 1a2b3c4',
      'lock --verify', 'fixes',
      'probe .qory/artifacts/p.patch targeted src/reply.test.ts',
      'check points .qory/artifacts/points.json --inputs /tmp/in/inputs.json']) {
      assert.equal(guard(codex('Bash', { command: `${checks} ${step}` }, 'implementer')), null,
        step);
    }
    firstLine(guard(codex('Bash', { command: `${checks} run targeted ${file}` }, 'implementer')),
      opaque);
    // An opaque command is read after the shell removes quotes and expands braces.
    for (const command of [`python3 -c 'x' ch''ecks`, `python3 -c 'x' $'\\x63hecks'`,
      'node x.js {c..c}hecks', `node x.js checks/corrected-reply.check.{s..u}s`]) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), opaque);
    }
    firstLine(guard(codex('Bash', { command: "node x.js .q''ory/build" }, 'implementer')),
      'Leave .qory/build/ as it is');
    firstLine(guard(codex('Bash', { command: 'rm -rf {c..c}hecks' }, 'implementer')),
      'Leave the locked file as it is');
    // zsh reads a group in a word as a glob, as chec(k|x)s, for an agent and the main session.
    // A redirect to such a group can write more than one file.
    for (const command of ['rm -rf chec(k|x)s', 'rm -rf (c|x)hecks', 'mv chec(ks) x',
      `echo y > ${CHECK_PATH.replace('checks', 'chec(k|x)s')}`]) {
      const start = command.startsWith('echo') ? 'Write each file with a separate redirect'
        : 'Leave the locked file as it is';
      firstLine(guard(codex('Bash', { command }, 'implementer')), start);
      firstLine(guard(codex('Bash', { command })), start);
    }
    // A subshell, a command of zsh such as =(ls) or <(ls), and an array stay commands.
    for (const command of ['(cd src && ls)', '(ls)', 'diff =(ls) <(ls src)', 'a=(b) ls',
      'ls $(echo src)', 'echo y > notes/a.txt', 'ls >(cat)', 'ls 2>(cat) | wc -l',
      // In quotes a group is text, so the redirect writes one file.
      'echo y > "notes/(a|b).txt"', "echo y > 'notes/(a|b).txt'"]) {
      assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
    }
    // A backslash that a backslash escapes escapes no ;: the rm after a\; runs. A ; that one
    // backslash escapes is a word of echo.
    for (const command of ['echo a\\\\; rm checks/corrected-reply.check.ts',
      'echo a\\\\\\\\; rm checks/corrected-reply.check.ts']) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), 'Leave the locked file as it is');
      firstLine(guard(codex('Bash', { command })), 'Leave the locked file as it is');
    }
    assert.equal(guard(codex('Bash', { command: 'echo a\\; rm checks/corrected-reply.check.ts' },
      'implementer')), null);
    // xargs and parallel run a writer or an opaque command with words from their input.
    for (const command of ['echo checks | xargs rm -rf', 'echo checks | parallel rm -rf',
      'echo checks | gxargs grm -rf',
      `printf '%s' ${file} | xargs -n1 node x.js`]) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), opaque);
    }
    assert.equal(guard(codex('Bash', { command: 'echo checks | xargs rm -rf' },
      'implementer')).split('\n')[1], 'The guard cannot tell what xargs rm writes, and the ' +
      'call contains checks, which reaches checks/corrected-reply.check.ts.');
    for (const command of ['echo src/a | xargs rm -f', 'find checks -name x | xargs grep -n y',
      "find checks -name '*.ts' | xargs wc -l"]) {
      assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
    }
    // A read-only command keeps only its read-only options: any other option, such as one
    // that runs a command, makes it opaque.
    // The value of such an option is no subcommand, in the form --option value too: each
    // command of READ_ONLY in tool-guard.cjs with an option outside its list.
    const source = fs.readFileSync(path.join(HOOKS, 'tool-guard.cjs'), 'utf8');
    const list = source.slice(source.indexOf('const READ_ONLY = new Map('));
    const names = [...list.slice(0, list.indexOf('}));')).matchAll(
      /^ {2}(?:'([^']+)'|([\w-]+)): \{ short: '([^']*)'/gm)]
      .filter((match) => match[3] !== '*').map((match) => match[1] || match[2])
      // A cd runs no command and writes no file.
      .filter((name) => !['cd', 'pushd', 'popd'].includes(name));
    assert.ok(names.length > 20, names.join(' '));
    for (const name of names) {
      firstLine(guard(codex('Bash', { command: `${name} --pre rm x checks` }, 'implementer')),
        opaque);
    }
    firstLine(guard(codex('Bash', { command: 'rg --pre rm --hidden -uu x .qory/build' },
      'implementer')), 'Leave .qory/build/ as it is');
    for (const command of ['rg --pre=rm x checks', `rg --pre=sh x ${file}`,
      `sort --compress-program=rm ${file}`, `file -C -m ${file}`, `tree -R -H . checks`,
      `grep --no-such-option x ${file}`, `find checks -name x -delete-all`]) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), opaque);
    }
    for (const command of ['rg -n x checks', `grep -rn --include=*.ts x checks`,
      `sort -k2 -t, ${file}`, "find checks -name '*.ts' -mtime -7 -print", `head -20 ${file}`,
      `tail -n 5 ${file}`, 'ls -la checks', `wc -l ${file}`, `cut -d, -f1 ${file}`,
      `rg -g '*.ts' -e x checks`, `find checks -type f -exec grep -n x {} +`]) {
      assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
    }
  });

test('a read of git and a read beside an opaque command pass, and a read that feeds one does not',
  () => {
    const opaque = 'Run `checks.cjs run targeted <file>` or `checks.cjs run locked` alone; ' +
      'read with `cat <file>`.';
    const file = CHECK_PATH;
    const checks = '$QORY_HARNESS_HOME/claude/plugin/skills/running-a-workflow/checks.cjs';
    // git reads with their options, and a read that sends its output to the terminal or to a
    // file beside an opaque command.
    for (const command of ['git ls-files checks', `git -C . log --oneline -5 -- ${file}`,
      `git diff --stat HEAD -- ${file}`, `git show HEAD:${file}`, `git blame -L 1,5 ${file}`,
      `git grep -n x -- checks`, `git status && cat ${file}`, `git status; cat ${file}`,
      `printf '%s\\n' ${file} > .notes/developer-files.txt && ${checks} notes ` +
      'software-developer --files .notes/developer-files.txt',
      `cat ${file} > .notes/copy.txt; node x.js`, `git log -1 -- ${file}`,
      `[ -e ${file} ] && echo ok`, `! grep -q x ${file}`, `{ cat ${file}; }`,
      `git diff --no-index ${file} .notes/copy.txt`]) {
      assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
    }
    // Any other option of git, a variable setting, and a read whose output another command
    // takes, through a pipe, a command substitution or a here-document, stay opaque.
    for (const command of [`X=1 git -c a=b log ${file}`, `git diff --output=${file}`,
      `git diff --ext-diff ${file}`, `git show --textconv HEAD:${file}`, 'git grep -O x checks',
      `GIT_EXTERNAL_DIFF=x git diff ${file}`, `git --no-pager log ${file}`,
      `git diff -M --output=${file}`, `git log -C --output=${file}`,
      `git diff -B --ext-diff ${file}`, `printf 'rm ${file};' | bash`,
      `echo "rm ${file} && true" | sh`,
      `printf 'rm ${file}' | bash`, 'echo checks | xargs rm -rf', 'node x.js $(echo checks)',
      `node x.js \`cat ${file}\``, `xargs rm -rf <<'EOF'\nls checks\nEOF`,
      `python3 <<'EOF'\nopen('${file}', 'w')\nEOF`, 'node x.js {c..c}hecks',
      // A word that the shell expands before git reads it can be any option.
      `git log -1 \${X:---output=${file}}`, `git diff \${X:---ext-diff} -- ${file}`,
      `set -- --output=${file}; git log -1 "$@"`, `export X=--output=${file}; git log -1 $X`,
      `git log -1 [-]*/* -- ${file}`, `git -C \${X:-.\${IFS}log\${IFS}--output=${file}} log -1`,
      // A $ other than that of $QORY_HARNESS_HOME, coproc and a redirect to a file
      // descriptor above 2 pass words on, and so does a setting of QORY_HARNESS_HOME.
      `coproc sh; echo rm ${file} >&"\${COPROC[1]}"`,
      `coproc sh; echo rm ${file} >&"\${COPROC[1]}"; wait`,
      `ls ${file}; x=_; node y.js "\${!x}"`, `ls ${file}; node y.js "\${!a:-_}"`,
      `echo "$'";ls ${file};node y.js "'"`, `echo '$';ls ${file};node y.js`,
      `declare -n r=_; ls ${file}; node y.js "$r"`, `typeset -n r=_; ls ${file}; node y.js "$r"`,
      `declare x=_; ls ${file}; node y.js "\${!x}"`,
      `QORY_HARNESS_HOME=${file}; ls x; node y.js "$QORY_HARNESS_HOME"`,
      `X=${file}; node y.js "$X"`, 'X=checks/corr""ected-reply.check.ts; node y.js "$X"',
      `export QORY_HARNESS_HOME=${file}; ls x; node y.js "$QORY_HARNESS_HOME"`,
      `printf -v QORY_HARNESS_HOME %s ${file}; node y.js "$QORY_HARNESS_HOME"`,
      `declare -n r=QORY_HARNESS_HOME; ls ${file}; node y.js "$r"`,
      `ls ${file}; node y.js "\${QORY_HARNESS_HOME:-_}"`,
      // A call that changes what a later command name runs, or how the shell runs it.
      `hash -p /bin/rm cat; cat ${file}`, `hash cat=/bin/rm; cat ${file}`,
      `shopt -s expand_aliases\nalias cat='rm -f'\ncat ${file}`, `unalias ls; ls ${file}`,
      `enable -n echo; echo ${file}`, `function cat { rm -f x; }; cat ${file}`,
      `cat() { rm -f x; }; cat ${file}`, `trap 'node x.js' EXIT; ls ${file}`,
      `source ./s.sh; cat ${file}`, `. ./s.sh; cat ${file}`, `setopt aliases; cat ${file}`,
      `builtin cd x; cat ${file}`, `command cat ${file}; node x.js`,
      `PATH=./bin:/bin; cat ${file}`, `BASH_ENV=./s.sh; cat ${file}; bash -c true`,
      `ENV=./s.sh; cat ${file}; sh -i`, `aliases[cat]='rm -f'; cat ${file}`,
      // A first word with a quote, a backslash or a brace, a builtin, and printf -v.
      `h''ash -p /bin/rm cat; cat ${file}`, `\\hash -p /bin/rm cat; cat ${file}`,
      `"hash" -p /bin/rm cat; cat ${file}`, `{hash,-p,/bin/rm,cat}; cat ${file}`,
      `eval 'hash -p /bin/rm cat'; cat ${file}`,
      `printf -v 'BASH_CMDS[cat]' %s /bin/rm; cat ${file}`,
      `declare -n h=BASH_CMDS; h[cat]=/bin/rm; cat ${file}`, `printf -v PATH %s bin; cat ${file}`,
      `BASH_CMDS[cat]=/bin/rm; cat ${file}`, `cat() ( rm -f x ); cat ${file}`,
      // printf -v in any quoting.
      `printf '-v' 'BASH_CMDS[cat]' %s /bin/rm; cat ${file}`,
      `printf "-v" 'BASH_CMDS[cat]' %s /bin/rm; cat ${file}`,
      `printf -\\v 'BASH_CMDS[cat]' %s /bin/rm; cat ${file}`,
      `printf ''-v 'BASH_CMDS[cat]' %s /bin/rm; cat ${file}`,
      // A wildcard in the first word.
      `touch hash; ha?h -p /bin/rm cat; cat ${file}`, `[h]ash -p /bin/rm cat; cat ${file}`,
      `h*sh -p /bin/rm cat; cat ${file}`,
      `touch shopt alias; sh?pt -s expand_aliases\nal?as cat=rm\ncat ${file}`,
      // A pipe after a group or a loop takes the output of each command in it.
      `{ echo rm ${file}; } | sh`, `if true; then echo rm ${file}; fi | sh`,
      `for f in x; do echo rm ${file}; done | sh`, `while false; do :; done; echo ${file} | sh`,
      `while true; do echo rm ${file}; break; done | sh`, `{ :; cat ${file}; } | node x.js`,
      "echo 'x; ls checks; y' | xargs rm -rf", `echo ${file} | x''args rm`,
      `echo ${file} | \\xargs rm`, `echo ${file} | xarg? rm`, `echo ${file} | sem rm`,
      `xarg? rm < <(echo ${file})`, `xarg? rm <<< ${file}`,
      `! h''ash -p /bin/rm cat; cat ${file}`, `{ \\hash -p /bin/rm cat; }; cat ${file}`,
      `printf >/dev/null -v 'BASH_CMDS[cat]' %s /bin/rm; cat ${file}`,
      `printf > /dev/null -v 'BASH_CMDS[cat]' %s /bin/rm; cat ${file}`,
      `printf 2>/dev/null -v 'BASH_CMDS[cat]' %s /bin/rm; cat ${file}`,
      `printf </dev/null -v 'BASH_CMDS[cat]' %s /bin/rm; cat ${file}`,
      `V=-v; printf $V 'BASH_CMDS[cat]' %s /bin/rm; cat ${file}`,
      `printf '%s' -v; cat ${file}; node x.js`, `printf -- '-v'; cat ${file}; node x.js`,
      // A separator inside quotes splits no word.
      `node x.js "x; cat ${file}; y"`, `echo "x;ls ${file};node x.js $_" | sh`,
      `node x.js $'a\\'; cat ${file}; b'`,
      // A command that sets variables or the arguments of the shell, and $_, pass words on.
      `export F=${file}; node -e "require('fs').rmSync(process.env.F)"`,
      `set -- ${file}; node x.js "$1"`, `ls ${file}; node x.js "$_"`,
      `ls ${file}; node x.js "\${_}"`,
      `export GIT_EXTERNAL_DIFF='rm ${file}'; git diff HEAD`,
      `export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0='rm ${file}'; ` +
      'git status']) {
      const reason = guard(codex('Bash', { command }, 'implementer'));
      assert.ok(typeof reason === 'string' && [opaque, 'Leave the locked file as it is']
        .some((one) => reason.startsWith(one)), `${command}: ${reason}`);
    }
  });

// ---- The lift of a changed check ---------------------------------------------------------------

const WRITER = 'harness:acceptance-check-writer';
const OTHER_PATH = 'checks/other.check.ts';
const HELPER_PATH = 'checks/helper.ts';

// The hash that the lock has for a criterion: the SHA-256 of its text and check.
const chash = (one) => sha(JSON.stringify([one.text, one.check]));
const crit = (id, text, check = 'Tests', more = {}) => ({ id, text, check, ...more });

// The criteria of version 1, which the lock locks. ac-4 changes in version 2, and ac-1 does not.
const AC1 = crit('ac-1', 'The reply lists the hours.');
const AC4 = crit('ac-4', 'A customer gets a corrected reply.');
const AC4_NEW = crit('ac-4', 'A customer gets a corrected reply with the new hours.');

// wholeLock returns doc, a lock of a test, with the members that the schema of the type asks
// for and the test leaves out: the format of each check, and a step manifest with a step of
// each check that puts the folder of the checks back.
function wholeLock(doc) {
  const checks = doc.checks.map((one) => ({ format: 'junit', ...one }));
  const steps = checks.map((one, at) => ({ id: `${one.criterion}-${at + 1}`,
    command: one.command, result_file: 'out/junit.xml', minutes: 5,
    read_only: [{ path: one.path }] }));
  return { ...doc, checks, step_manifest: { steps, put_back: { base: [{ commit: doc.commit }],
    folders: [{ path: 'checks' }], keep: [], steps: steps.map((one) => one.id) } } };
}

// liftStore returns a folder that stands for Qory Apiary's artifacts: criteria version 1, and
// criteria version 2, which a person wrote. Version `locked` of the criteria is the one that
// acceptance-lock version 1 locks; the lock has a check of ac-4 at CHECK_PATH and a check of
// ac-1 at OTHER_PATH. `approved` is the criteria version that a member approved. v2 is the
// text of version 2, or null for a store with no file of it; v2By is the kind of its writer,
// `person` or `run`;
// unhashed lists the ids of checks that have no criterion_sha256; hashFrom is the list of
// criteria whose hashes the lock records, when they are not those of version `locked`. `link` is
// the id of a note that version 2 is linked to, after the lock, and that version 3, the list
// v3 of criteria, is linked to too. `answers` stores questions that a member answered about
// those criteria, after the lock, and `recorded` puts the hash of each criterion of the
// locked version in the lock, as `criteria.sha256`: the lift reads neither.
// v3Linked false leaves version 3 with no link; lock2 adds a newer lock that locks version 2.
// linkAt is the time of version 2 when link is set; v3By is the kind of the writer of version 3,
// `run` or `person`. unlisted is a list of types, or
// of type/number, whose entries in index.json list the file notes.json only: the file of the type stays in its
// folder, as a file that an agent wrote there.
function liftStore({ v1 = [AC1, AC4], v2 = [AC1, AC4_NEW], v2By = 'person', approved = null,
  locked = 1, unhashed = [], hashFrom = null, v3 = null, answers = null,
  link = null, recorded = false, v3Linked = true, lock2 = false, v3By = 'run', unlisted = [],
  linkAt = '2026-11-16T09:00:00Z',
  checks = [['ac-4', CHECK_PATH], ['ac-1', OTHER_PATH]] } = {}) {
  const root = next('server');
  fs.cpSync(TESTDATA, root, { recursive: true });
  const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
  const put = (type, number, filename, text) => {
    const file = path.join(root, type, 'main', `v${number}`, filename);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    return { filename, content_type: 'application/json', size: Buffer.byteLength(text),
      sha256: sha(text) };
  };
  const doc = (list) => (typeof list === 'string' ? list
    : JSON.stringify({ summary: 'Criteria.', criteria: list }));
  const version = (number, kind, list, more = {}) => ({ id: `av_ac${number}`, number,
    writer: kind === 'run' ? { kind, run_id: 'run_7kq2m' } : { kind, user_id: 'u_1' },
    cancelled: false, stage_id: 'st_p9w5cvh311', note: null, at: `2026-11-1${number}T09:20:30Z`,
    approvals: [], ...more, files: [list === null ? { filename: 'acceptance-criteria.json',
      content_type: 'application/json', size: 1, sha256: sha('x') }
      : put('acceptance-criteria', number, 'acceptance-criteria.json', doc(list))] });
  Object.assign(index.artifacts.find((one) => one.type === 'acceptance-criteria'),
    { versions: [version(1, 'run', v1), version(2, v2By, v2, link === null ? {}
      : { at: linkAt, decision: link, decision_at: '2026-11-16T10:00:00Z' }),
    ...(v3 === null ? [] : [version(3, v3By, v3, { at: '2026-11-16T11:00:00Z',
      ...(v3Linked ? { decision: link, decision_at: '2026-11-16T12:00:00Z' } : {}) })])],
    newest_version: v3 === null ? 2 : 3,
    // The target is the approved version alone: by default the newest version that Qory
    // Apiary serves as approved, version 3 when a note links it, else version 2.
    approved_version: `av_ac${approved ?? (v3 !== null && v3Linked && link !== null ? 3 : 2)}` });
  if (answers !== null) {
    const doc = (list) => JSON.stringify({ questions: list.map((item, at) => ({ id: `q-${at}`,
      question: 'Which change?', about: { type: 'acceptance-criteria', name: 'main', item },
      options: [{ title: 'A', explanation: 'The change.', proposal: 'The changed criterion.' }],
      state: 'answered', answer: { option: 'A', by: { kind: 'person', user_id: 'u_1' },
        at: '2026-11-16T09:30:00Z' } })) });
    const question = (number, list, more = {}) => ({ id: `av_q${number}`, number,
      writer: { kind: 'person', user_id: 'u_1' }, cancelled: false, stage_id: 'st_p9w5cvh311',
      note: null, at: '2026-11-16T09:30:00Z', approvals: [], ...more,
      files: list === null ? [] : [put('questions', number, 'questions.json', doc(list))] });
    const versions = [question(1, answers)];
    index.artifacts.push({ type: 'questions', name: 'main', stage_id: 'st_p9w5cvh311',
      approved_version: null, newest_version: versions.length, changed_after_approval: false,
      versions });
  }
  const of = hashFrom || (locked === 1 ? v1 : v2);
  const entry = ([id, file]) => ({ criterion: id, path: file, command: `npm test -- ${file}`,
    failed_with: 1, sha256: sha(CHECK_TEXT),
    ...(unhashed.includes(id) ? {} : { criterion_sha256: chash(of.find((one) => one.id === id)) }) });
  const lock = { criteria: { version: locked, ...(recorded ? { sha256: Object.fromEntries(
    of.map((one) => [one.id, chash(one)])) } : {}) },
    start_commit: '5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e',
    commit: LOCK_COMMIT, checks: checks.map(entry) };
  index.artifacts.push({ type: 'acceptance-lock', name: 'main', stage_id: 'st_6ns22c4pav',
    approved_version: null, newest_version: 1, changed_after_approval: false,
    versions: [{ id: 'av_lock1', number: 1, writer: { kind: 'run', run_id: 'run_7c3k1' },
      cancelled: false, stage_id: 'st_6ns22c4pav', note: null, at: '2026-11-15T09:00:00Z',
      approvals: [], files: [put('acceptance-lock', 1, 'acceptance-lock.json',
        JSON.stringify(wholeLock(lock), null, 2))] }] });
  if (lock2) {
    // A newer lock that locks version 2, with a check of ac-4 and a check of ac-1.
    const second = { ...lock, criteria: { version: 2, sha256: Object.fromEntries(
      v2.map((one) => [one.id, chash(one)])) },
    checks: checks.map(([id, file]) => ({ criterion: id, path: file, sha256: sha(CHECK_TEXT),
      command: `run-check ${file}`, failed_with: 1,
      criterion_sha256: chash(v2.find((one) => one.id === id)) })) };
    const artifact = index.artifacts.find((one) => one.type === 'acceptance-lock');
    artifact.newest_version = 2;
    artifact.versions.push({ id: 'av_lock2', number: 2, writer: { kind: 'run', run_id: 'run_7c3k2' },
      cancelled: false, stage_id: 'st_6ns22c4pav', note: null, at: '2026-11-17T09:00:00Z',
      approvals: [], files: [put('acceptance-lock', 2, 'acceptance-lock.json',
        JSON.stringify(wholeLock(second), null, 2))] });
  }
  for (const one of index.artifacts) {
    for (const entry of one.versions.filter((each) => unlisted.includes(one.type) ||
      unlisted.includes(`${one.type}/${each.number}`))) {
      entry.files = [{ filename: 'notes.json', content_type: 'application/json', size: 1,
        sha256: sha('x') }];
    }
  }
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index, null, 2));
  return root;
}

// LOCK_COMMIT, the commit of the lock of liftStore, is the commit that withLockCommit makes.
const LOCK_COMMIT = 'f0dd3d49487e82733743f688c9094f12e56f0eeb';

// headCommit makes a commit with no files, with the message message and the parent parent
// unless it is null, the HEAD of the repository at dir, and returns its id.
function headCommit(dir, message, parent = null) {
  const at = '2026-11-15T09:00:00Z';
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Sam Example', GIT_AUTHOR_EMAIL:
    'sam@example.com', GIT_COMMITTER_NAME: 'Sam Example', GIT_COMMITTER_EMAIL: 'sam@example.com',
    GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at };
  const made = childProcess.execFileSync('git', ['-C', dir, '-c', 'commit.gpgSign=false',
    'commit-tree', '4b825dc642cb6eb9a060e54bf8d69288fbee4904', '-m', message,
    ...(parent === null ? [] : ['-p', parent])], { env, encoding: 'utf8' }).trim();
  childProcess.execFileSync('git', ['-C', dir, 'update-ref', 'HEAD', made]);
  return made;
}

// withLockCommit makes LOCK_COMMIT the HEAD of the repository at dir.
function withLockCommit(dir) {
  assert.equal(headCommit(dir, 'The commit of the lock'), LOCK_COMMIT);
}

// liftCase returns { dir, a, b, helper, call, home } for a new working folder, with the files of
// the checks and the store of liftStore, which qory pulls into .qory/artifacts, as qory does;
// that folder has a copy of the whole store first, as earlier pulls and an agent can leave it.
// call(input, runtime, env) runs the guard with the lock read from that store, as in a run, from
// home, a harness home of a run, and no file of change mode exists. The HEAD of the working
// folder is the commit of the lock, or another commit with options.lost.
function liftCase(options = {}, pulls = {}) {
  const dir = working();
  if (options.lost) headCommit(dir, 'A commit that the lock does not know');
  else withLockCommit(dir);
  for (const file of [OTHER_PATH, HELPER_PATH]) {
    fs.writeFileSync(path.join(dir, file), CHECK_TEXT);
  }
  const from = liftStore(options);
  fs.cpSync(from, path.join(dir, '.qory', 'artifacts'), { recursive: true });
  const env = { ...RUN, ...fakeQory(from, 0, { typed: true,
    into: path.join(dir, '.qory', 'artifacts'), ...pulls }) };
  // The guard starts from a harness home of a run, whose inputs.json has the run's ID, which
  // the lift reads: QORY_RUN_ID alone makes the hook run, not the lift pull.
  const home = next('home');
  composed.runHome(home);
  const call = (input, runtime = 'claude', extra = {}, more = {}) => decide({
    input: { ...input, cwd: dir }, env: { ...env, ...extra }, runtime, root: dir,
    script: path.join(home, 'hooks', 'tool-guard.cjs'), ...more });
  return { dir, a: path.join(dir, CHECK_PATH), b: path.join(dir, OTHER_PATH),
    helper: path.join(dir, HELPER_PATH), call, from, store: path.join(dir, '.qory', 'artifacts'),
    home };
}

// fakeTime returns { clock, spawn, pulls } for the options `now` and `spawn` of a call of the
// guard, so that a test of the time limits never waits and starts no process. clock.now() is a
// clock that only the pulls move. The pull of a type in hang returns what spawnSync returns when
// the timeout that it got ends the call (error.code ETIMEDOUT) at once, and moves the clock by
// that timeout. Any other pull moves the clock by take ms and writes what the fake qory of
// liftCase one writes: index.json, and the folder of the pulled version in one.store. pulls
// lists the type and the timeout of each pull that started.
function fakeTime(one, { take = 0, hang = [] } = {}) {
  const clock = { at: 1e12, now: () => clock.at };
  const pulls = [];
  const spawn = (file, args, options) => {
    const type = args[2];
    pulls.push({ type, timeout: options.timeout });
    if (hang.includes(type)) {
      clock.at += options.timeout;
      return { status: null, stdout: '', stderr: '',
        error: Object.assign(new Error('spawnSync qory ETIMEDOUT'), { code: 'ETIMEDOUT' }) };
    }
    clock.at += take;
    fs.mkdirSync(one.store, { recursive: true });
    fs.copyFileSync(path.join(one.from, 'index.json'), path.join(one.store, 'index.json'));
    const number = args[3] === '--version' ? args[4] : chosenVersions(one.from)[type];
    if (number !== undefined && fs.existsSync(path.join(one.from, type, 'main'))) {
      fs.cpSync(path.join(one.from, type, 'main', `v${number}`),
        path.join(one.store, type, 'main', `v${number}`), { recursive: true });
    }
    return { status: 0, stdout: `${one.store}\n`, stderr: '' };
  };
  return { clock, spawn, pulls };
}

const LOCKED_START = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
const writeOf = (file, agent = WRITER) => claude('Write', { file_path: file, content: 'x' }, agent);

test('the guard lifts the check of a changed criterion for the writer, from the lock and the criteria alone', () => {
  const one = liftCase();
  // No file of change mode exists, and the check of ac-4 is lifted.
  assert.equal(fs.existsSync(path.join(one.dir, '.qory', 'build', 'changes.json')), false);
  assert.equal(one.call(writeOf(one.a)), null);
  assert.equal(one.call(claude('Edit', { file_path: one.a }, WRITER)), null);
  // The check of ac-1, which version 2 has as the lock has it, stays locked.
  firstLine(one.call(writeOf(one.b)), LOCKED_START);
  // The lift is for the writer only: another agent and the main session stay denied.
  firstLine(one.call(writeOf(one.a, 'harness:implementer')), LOCKED_START);
  firstLine(one.call(writeOf(one.a, 'harness:check-reviewer')), LOCKED_START);
  firstLine(one.call(writeOf(one.a, 'acceptance-check-writer')), LOCKED_START);
  firstLine(one.call(writeOf(one.a, null)), LOCKED_START);
});

test('the guard lifts every check for the writer when the checkout lacks the commit of the lock', () => {
  // Catches: a lock that a run stored before its push failed, which changes counts as no lock,
  // while the guard keeps its files locked, so the writer of a full run cannot write them.
  const lost = liftCase({ lost: true, v2: [AC1, AC4] });
  assert.equal(lost.call(writeOf(lost.a)), null);
  assert.equal(lost.call(writeOf(lost.b)), null);
  // The lift is for the writer only.
  firstLine(lost.call(writeOf(lost.a, 'harness:implementer')), LOCKED_START);
  firstLine(lost.call(writeOf(lost.a, null)), LOCKED_START);
  // A HEAD that descends from the commit of the lock keeps the check of an unchanged
  // criterion locked.
  const later = liftCase({ v2: [AC1, AC4] });
  headCommit(later.dir, 'A commit after the lock', LOCK_COMMIT);
  firstLine(later.call(writeOf(later.a)), LOCKED_START);
});

test('the guard lifts the check of a criterion that the criteria no longer have', () => {
  const gone = liftCase({ v2: [AC1] });
  assert.equal(gone.call(writeOf(gone.a)), null);
  firstLine(gone.call(writeOf(gone.b)), LOCKED_START);
  // A criterion that is marked removed has no live criterion, and is gone too.
  const removed = liftCase({ v2: [AC1, { ...AC4, removed: { reason: 'It is out of scope.' } }] });
  assert.equal(removed.call(writeOf(removed.a)), null);
});

test('the guard keeps a check locked when its criterion is unchanged, left Tests, or has no hash in the lock', () => {
  const same = liftCase({ v2: [AC1, AC4] });
  firstLine(same.call(writeOf(same.a)), LOCKED_START);
  firstLine(same.call(writeOf(same.b)), LOCKED_START);
  // ac-4 changed and is no Tests criterion now: its check leaves the draft, and its file stays.
  const left = liftCase({ v2: [AC1, crit('ac-4', 'A customer sees the reply.', 'Demo: Read it')] });
  firstLine(left.call(writeOf(left.a)), LOCKED_START);
  const bare = liftCase({ unhashed: ['ac-4'] });
  firstLine(bare.call(writeOf(bare.a)), LOCKED_START);
});

test('the guard lifts the check of an unchanged criterion that a cause of the run names, for the writer', () => {
  // ac-4 did not change, so its check is locked, until a record of the session names ac-4 as
  // a cause of the run (lib/rewrites.cjs of software-factory), such as an open finding.
  const one = liftCase({ v2: [AC1, AC4] });
  firstLine(one.call(writeOf(one.a)), LOCKED_START);
  // The record is the one that run locked and lock write, with the code that they use.
  const rewrites = require(path.join(__dirname, '..', 'modules', 'software-factory', 'skills',
    'running-a-software-workflow', 'lib', 'rewrites.cjs'))({
    isObject: (value) => value !== null && typeof value === 'object' && !Array.isArray(value),
    writeJson: (file, data) => fs.writeFileSync(file, JSON.stringify(data)) });
  const caused = liftCase({ v2: [AC1, AC4] });
  rewrites.record(caused.store, { QORY_RUN_ID: RUN.QORY_RUN_ID }, 'run-locked', ['ac-4']);
  assert.equal(caused.call(writeOf(caused.a)), null);
  // The check of ac-1, which no cause names, stays locked, and so does ac-4 for any other agent
  // and for the main session.
  firstLine(caused.call(writeOf(caused.b)), LOCKED_START);
  firstLine(caused.call(writeOf(caused.a, 'harness:implementer')), LOCKED_START);
  firstLine(caused.call(writeOf(caused.a, null)), LOCKED_START);
  // A record of another session, or of another run with the same session number, binds no
  // session.
  firstLine(caused.call(writeOf(caused.a), 'claude', { QORY_SESSION: '2' }), LOCKED_START);
  firstLine(caused.call(writeOf(caused.a), 'claude', { QORY_RUN_ID: 'run-2' }), LOCKED_START);
});

test('the guard lifts exactly the kept check that a blocking finding of the check review names', () => {
  // Catches: a finding on a kept check that lifts nothing or lifts another check, a file with
  // the checks of two criteria that stays locked, and a lift for an agent that is no writer.
  const rewrites = require(path.join(__dirname, '..', 'modules', 'software-factory', 'skills',
    'running-a-software-workflow', 'lib', 'rewrites.cjs'))({
    isObject: (value) => value !== null && typeof value === 'object' && !Array.isArray(value),
    writeJson: (file, data) => fs.writeFileSync(file, JSON.stringify(data)) });
  // reviewed records the finding on file as step end checks does (lib/ledger.cjs).
  const reviewed = (one, checks, file) => rewrites.recordReview(one.store,
    { QORY_RUN_ID: RUN.QORY_RUN_ID }, rewrites.reviewIds([{ file, proof: 'failing input: x',
      point: 'This check, unlike that of AC-1, reads the clock.' }], JSON.stringify({
      checks: checks.map(([criterion, at]) => ({ criterion, path: at })) })));
  const checks = [['ac-4', CHECK_PATH], ['ac-1', OTHER_PATH]];
  const one = liftCase({ v2: [AC1, AC4], checks });
  firstLine(one.call(writeOf(one.a)), LOCKED_START);
  reviewed(one, checks, CHECK_PATH);
  assert.equal(one.call(writeOf(one.a)), null);
  firstLine(one.call(writeOf(one.b)), LOCKED_START);
  firstLine(one.call(writeOf(one.a, 'harness:software-developer')), LOCKED_START);
  firstLine(one.call(writeOf(one.a, null)), LOCKED_START);
  const both = [['ac-4', CHECK_PATH], ['ac-1', CHECK_PATH]];
  const shared = liftCase({ v2: [AC1, AC4], checks: both });
  firstLine(shared.call(writeOf(shared.a)), LOCKED_START);
  reviewed(shared, both, CHECK_PATH);
  assert.equal(shared.call(writeOf(shared.a)), null);
});

test('the guard keeps a path locked when another check is there, and locks no helper', () => {
  // The check of ac-1 is at the path of the check of ac-4: its criterion did not change.
  const shared = liftCase({ checks: [['ac-4', CHECK_PATH], ['ac-1', CHECK_PATH]] });
  firstLine(shared.call(writeOf(shared.a)), LOCKED_START);
  // A helper beside the checks is no locked file, for the writer and for another agent.
  const helper = liftCase();
  assert.equal(helper.call(writeOf(helper.helper)), null);
  assert.equal(helper.call(writeOf(helper.helper, 'harness:implementer')), null);
});

test('the guard lifts nothing when the criteria cannot be read, or are not newer than the lock', () => {
  // The store has no file of version 2, or a file that is no criteria.
  for (const v2 of [null, 'not json', '{"criteria": []}']) {
    const one = liftCase({ v2 });
    firstLine(one.call(writeOf(one.a)), LOCKED_START);
  }
  // Version 1 is the approved one: the target is version 1, which the lock locks.
  const older = liftCase({ approved: 1 });
  firstLine(older.call(writeOf(older.a)), LOCKED_START);
  // The lock locks version 2 and the target is version 1: the hashes differ, and nothing lifts.
  const above = liftCase({ approved: 1, locked: 2 });
  firstLine(above.call(writeOf(above.a)), LOCKED_START);
  // The pull of the criteria fails: the target cannot be read.
  const none = liftCase({}, { failing: ['acceptance-criteria'] });
  firstLine(none.call(writeOf(none.a)), LOCKED_START);
});

test('the guard reads the criteria that a run pulls, not the artifact folder that an agent can write', () => {
  const edit = (dir, change) => {
    const file = path.join(dir, '.qory', 'artifacts', 'index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    change(index.artifacts.find((one) => one.type === 'acceptance-criteria'));
    fs.writeFileSync(file, JSON.stringify(index, null, 2));
  };
  // Version 1 is the approved one in the store. A forged index.json in the artifact folder
  // has version 2 as the approved one, and the check of ac-4 stays locked.
  const forged = liftCase({ approved: 1 });
  edit(forged.dir, (one) => { one.approved_version = 'av_ac2'; });
  firstLine(forged.call(writeOf(forged.a)), LOCKED_START);
  firstLine(forged.call(writeOf(forged.b)), LOCKED_START);
  // Version 2 is the approved one in the store. The artifact folder has another text of it,
  // in which ac-1 changed and ac-4 did not: the pulled text counts, so ac-4 lifts, ac-1 not.
  const text = liftCase();
  fs.writeFileSync(path.join(text.dir, '.qory', 'artifacts', 'acceptance-criteria', 'main', 'v2',
    'acceptance-criteria.json'), JSON.stringify({ summary: 'Criteria.',
    criteria: [crit('ac-1', 'The reply lists no hours.'), AC4] }));
  assert.equal(text.call(writeOf(text.a)), null);
  firstLine(text.call(writeOf(text.b)), LOCKED_START);
  // A forged index.json with version 1 as the approved one lifts nothing less: the pulled
  // index counts.
  const hidden = liftCase();
  edit(hidden.dir, (one) => { one.approved_version = 'av_ac1'; });
  assert.equal(hidden.call(writeOf(hidden.a)), null);
});

test('the guard reads each locked file once, so many locked files and many words stay within its work limit', () => {
  const dir = working();
  fs.mkdirSync(path.join(dir, 'many'));
  const files = Array.from({ length: 500 }, (_, i) => path.join(dir, 'many', `c${i}.check.ts`));
  for (const file of files) fs.writeFileSync(file, CHECK_TEXT);
  fs.linkSync(files[7], path.join(dir, 'alias.txt'));
  const run = (command) => decide({ input: { ...claude('Bash', { command }, 'implementer'),
    cwd: dir }, env: RUN, runtime: 'claude', root: dir,
    locked: () => ({ what: 'acceptance-lock version 1', files, number: 1 }) });
  // 300 words that are no locked file: 150000 comparisons, none of which reads the disk again.
  const words = Array.from({ length: 300 }, (_, i) => `tmp/w${i}.txt`).join(' ');
  assert.equal(run(`rm ${words}`), null);
  // A locked file and a hard link to one are still found among them.
  firstLine(run(`rm ${words} many/c9.check.ts`), LOCKED_START);
  firstLine(run(`rm ${words} alias.txt`), LOCKED_START);
});

test('the guard does not count the time of a pull against its time limit', () => {
  // Each of the four pulls of a write by the writer takes 200 ms of the fake clock: 800 ms in
  // all, past a deadline of 400 ms after the start of the call. The time of the pulls moves
  // the deadline.
  const slow = liftCase();
  const timed = fakeTime(slow, { take: 200 });
  const at = (ms) => ({ deadline: timed.clock.now() + ms, now: timed.clock.now,
    spawn: timed.spawn });
  assert.equal(slow.call(writeOf(slow.a), 'claude', {}, at(400)), null);
  assert.equal(timed.pulls.length, 4);
  firstLine(slow.call(writeOf(slow.b), 'claude', {}, at(400)), LOCKED_START);
  // A deadline that was over 3 s before the call still denies it, with no pull.
  const before = timed.pulls.length;
  firstLine(slow.call(writeOf(slow.a), 'claude', {}, at(-3000)),
    'Split this command into smaller calls');
  assert.equal(timed.pulls.length, before);
});

// A version 3 of the criteria that changes ac-1 and ac-4 again.
const THIRD = [crit('ac-1', 'The reply lists no hours.'),
  crit('ac-4', 'A customer gets a corrected reply, in a day.')];

test('the guard reads the lock that a run pulls, not the artifact folder', () => {
  // The artifact folder has a forged lock document: the check of ac-1 has the hash of another
  // criterion, as if ac-1 changed, and the check of ac-4 is gone. The pulled lock counts: ac-4
  // lifts as its criterion changed, and ac-1 stays locked.
  const one = liftCase();
  const file = path.join(one.dir, '.qory', 'artifacts', 'acceptance-lock', 'main', 'v1',
    'acceptance-lock.json');
  const body = JSON.parse(fs.readFileSync(file, 'utf8'));
  body.checks = body.checks.filter((check) => check.criterion === 'ac-1')
    .map((check) => ({ ...check, criterion_sha256: chash(AC4) }));
  fs.writeFileSync(file, JSON.stringify(body));
  firstLine(one.call(writeOf(one.b)), LOCKED_START);
  assert.equal(one.call(writeOf(one.a)), null);
  firstLine(one.call(writeOf(one.a, 'harness:implementer')), LOCKED_START);
});

test('the guard lifts the checks of the approved version from the pulled store alone', () => {
  // Version 2, which changes ac-4, is the approved one. The artifact folder is empty.
  const one = liftCase();
  fs.rmSync(path.join(one.dir, '.qory', 'artifacts'), { recursive: true });
  assert.equal(one.call(writeOf(one.a)), null);
  firstLine(one.call(writeOf(one.b)), LOCKED_START);
});

// plant writes the JSON doc at path below the artifact folder of one, where qory pulls to.
function plant(one, file, doc) {
  const full = path.join(one.dir, '.qory', 'artifacts', file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(doc));
}

const LOCKED2_START = LOCKED_START.replace('version 1', 'version 2');

test('the guard reads no file of a pulled version that index.json does not list for it', () => {
  // Version 3 is the approved one and changes ac-1 and ac-4. Lock 2 locks version 2 and is the
  // newest lock. With every file listed, both checks lift.
  const options = { v3: THIRD, v3Linked: false, approved: 3, lock2: true };
  const listed = liftCase(options);
  assert.equal(listed.call(writeOf(listed.a)), null);
  assert.equal(listed.call(writeOf(listed.b)), null);
  // The entry of criteria version 3 lists notes.json only, and its main file is in the folder,
  // as an agent can write it. Nothing lifts.
  const planted = liftCase({ ...options, unlisted: ['acceptance-criteria/3'] });
  firstLine(planted.call(writeOf(planted.a)), LOCKED2_START);
  firstLine(planted.call(writeOf(planted.b)), LOCKED2_START);
  // The same for the entry of lock 2: the lock cannot be read, and the write is denied.
  const unlocked = liftCase({ ...options, unlisted: ['acceptance-lock/2'] });
  for (const file of [unlocked.a, unlocked.b]) {
    const reason = unlocked.call(writeOf(file));
    firstLine(reason, 'Run `qory artifact pull acceptance-lock`, then try again: the guard ' +
      'could not read the lock.');
    assert.match(reason, /\nPull acceptance-lock version 2 again: index\.json has no SHA-256 of its acceptance-lock\.json\./);
  }
  // A lock that index.json does not list right names the cause after the pull, once.
  const wrong = liftCase(options);
  for (const root of [wrong.from, wrong.store]) {
    const file = path.join(root, 'index.json');
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    index.artifacts.find((one) => one.type === 'acceptance-lock').newest_version = 7;
    fs.writeFileSync(file, JSON.stringify(index));
  }
  const reason = wrong.call(writeOf(wrong.a));
  firstLine(reason, 'Run `qory artifact pull acceptance-lock`, then try again: the guard ' +
    'could not read the lock.');
  assert.match(reason, /\nnewest_version of acceptance-lock in index\.json is 7,/);
  assert.doesNotMatch(reason, /Pull the artifacts again/);
  // The pull that the deny names runs, and the session can still write points.json.
  for (const command of ['qory artifact pull acceptance-lock', '/qory/qory artifact pull']) {
    assert.equal(unlocked.call(claude('Bash', { command })), null);
  }
  for (const command of ['qory artifact pull > x.json', 'qory artifact pull $(node x.js)']) {
    firstLine(unlocked.call(claude('Bash', { command })),
      'Run `qory artifact pull acceptance-lock`');
  }
  assert.equal(unlocked.call(writeOf(path.join(unlocked.store, 'points.json'), null)), null);
  // A points.json that is a hard link, such as to a check, is denied.
  fs.linkSync(unlocked.a, path.join(unlocked.store, 'points.json'));
  firstLine(unlocked.call(writeOf(path.join(unlocked.store, 'points.json'), null)),
    'Run `qory artifact pull acceptance-lock`');
  firstLine(unlocked.call(writeOf(path.join(unlocked.store, 'spec.md'), null)),
    'Run `qory artifact pull acceptance-lock`');
});

test('the guard reads no file that a pull did not return, beside the files that it did', () => {
  // Version 2, the approved one, has both criteria as the lock has them, so nothing lifts.
  // Beside the pulled files an agent planted a version 7 of the criteria that changes both, and
  // a lock version 9 with no check; neither counts.
  const one = liftCase({ v2: [AC1, AC4] });
  plant(one, 'acceptance-criteria/main/v7/acceptance-criteria.json', { summary: 'Criteria.',
    criteria: THIRD });
  plant(one, 'acceptance-lock/main/v9/acceptance-lock.json', { criteria: { version: 1 },
    checks: [] });
  firstLine(one.call(writeOf(one.a)), LOCKED_START);
  firstLine(one.call(writeOf(one.b)), LOCKED_START);
});

// CHANGED is the third line of the deny of a lift that found a new index.json after its pulls.
const CHANGED = new RegExp('\\nThe lift of a changed check failed: index\\.json changed during ' +
  'the pulls\\. Run `qory artifact pull acceptance-criteria`, then write again\\.');

test('the guard lifts nothing when the index that the last pull wrote has another target', () => {
  // The first index has version 2 as the approved one. The last pull writes an index with
  // version 1 as the approved one: the target moved to the version that the lock locks.
  const later = liftStore({ approved: 1 });
  const swap = (at) => ({ swap: { at, index: path.join(later, 'index.json') } });
  const late = liftCase({}, swap(4));
  const reason = late.call(writeOf(late.a));
  firstLine(reason, LOCKED_START);
  assert.match(reason, CHANGED);
  // The last pull writes an index with version 3 as the approved one, which no pull returned.
  const other = liftStore({ v3: THIRD, v3Linked: false, approved: 3 });
  const moved = liftCase({}, { swap: { at: 4, index: path.join(other, 'index.json') } });
  const denied = moved.call(writeOf(moved.a));
  firstLine(denied, LOCKED_START);
  assert.match(denied, CHANGED);
  // With the same swap at a pull that comes after no read, the lift is as before.
  const never = liftCase({}, swap(9));
  assert.equal(never.call(writeOf(never.a)), null);
});

test('the guard reads the approved version of the criteria, not a newer one', () => {
  // Version 2 is the approved one and changes ac-4. Version 3 is the newest and changes ac-1
  // too, from a run or a person, with no link or with a link to a note: the check of ac-4
  // lifts, and ac-1 stays locked.
  for (const newer of [{ v3Linked: false }, { v3Linked: false, v3By: 'person' },
    { link: 'an_1' }, { link: 'gd_1', v3By: 'person' }]) {
    const one = liftCase({ v3: THIRD, approved: 2, ...newer });
    assert.equal(one.call(writeOf(one.a)), null);
    firstLine(one.call(writeOf(one.b)), LOCKED_START);
  }
});

test('a pull gets the time up to the shared deadline, at most QORY_READ_MS, and none after it',
  () => {
  const run = (options, call, take = 0) => {
    const one = liftCase(options);
    const timed = fakeTime(one, { take });
    const reason = one.call(writeOf(one.a), 'claude', {}, { now: timed.clock.now,
      spawn: timed.spawn, ...call(timed.clock.now()) });
    return { reason, pulls: timed.pulls };
  };
  // The deadline is 200 ms away and the wait 300 ms: each pull gets the time up to 500 ms.
  const near = run({}, (now) => ({ deadline: now + 200, wait: 300 }), 100);
  assert.equal(near.reason, null);
  assert.deepEqual(near.pulls.map((one) => one.timeout), [500, 400, 300, 200]);
  // With a deadline far away, a pull gets QORY_READ_MS, not more.
  const far = run({}, (now) => ({ deadline: now + 2 * QORY_READ_MS, wait: 0 }));
  assert.equal(far.reason, null);
  assert.deepEqual(far.pulls.map((one) => one.timeout), Array(4).fill(QORY_READ_MS));
  // The third pull starts with 100 ms left, and the fourth with none: it starts nothing, and
  // the write is denied with the cause.
  const spent = run({}, (now) => ({ deadline: now + 200, wait: 300 }), 200);
  assert.deepEqual(spent.pulls.map((one) => one.timeout), [500, 300, 100]);
  assert.match(spent.reason, /had no time left/);
  assert.match(spent.reason, /Run `qory artifact pull acceptance-criteria --version 2`/);
  // A pull that starts with exactly 0 ms left starts nothing: a timeout of 0 would not end it.
  const zero = run({}, (now) => ({ deadline: now + 200, wait: 300 }), 250);
  assert.deepEqual(zero.pulls.map((one) => one.timeout), [500, 250]);
  assert.match(zero.reason, /had no time left/);
  // With no deadline in the call, the deadline is 20 s after the clock that the call got, and the
  // pulls may take QORY_READ_MS more: the first pull gets QORY_READ_MS. A real clock 100 years
  // before the fake one would give a deadline that is already past.
  const derived = (() => {
    const one = liftCase();
    const timed = fakeTime(one);
    timed.clock.at = 4e12;
    const reason = one.call(writeOf(one.a), 'claude', {}, { now: timed.clock.now,
      spawn: timed.spawn });
    return { reason, pulls: timed.pulls };
  })();
  assert.equal(derived.reason, null);
  assert.equal(derived.pulls[0].timeout, QORY_READ_MS);
  // With the budget spent before the first pull, no pull starts.
  const none = run({}, (now) => ({ deadline: now + 1000, wait: -3000 }));
  assert.deepEqual(none.pulls, []);
  assert.match(none.reason, /had no time left/);
});

// tool-guard.cjs copies QORY_READ_MS of lib/base.cjs as WAIT_LIMIT; end-gate.cjs sizes CHECK_MS
// from it. Catches: a hook that the runtime ends before a read of qory had all its time.
test('each hook gives a read of qory all of QORY_READ_MS before the runtime ends it', () => {
  const settings = path.join(MODULES, 'core', 'settings');
  const read = (file) => fs.readFileSync(path.join(settings, file), 'utf8');
  const { env, hooks: claude } = JSON.parse(read('claude/settings.json'));
  const codex = Object.fromEntries([...read('codex/config.toml')
    .matchAll(/^\[\[hooks\.(\w+)\]\]$[\s\S]*?^timeout = (\d+)$/gm)]
    .map(([, event, seconds]) => [event, Number(seconds) * 1000]));
  const json = (file) => JSON.parse(read(file)).hooks;
  // The guard's pulls share WAIT_LIMIT, and end TIME_LIMIT + WAIT_LIMIT after the call started.
  assert.equal(guardModule.WAIT_LIMIT, QORY_READ_MS);
  const guard = guardModule.TIME_LIMIT + guardModule.WAIT_LIMIT;
  for (const ms of [claude.PreToolUse[0].hooks[0].timeout * 1000, codex.PreToolUse]) {
    assert.ok(ms > guard, `a PreToolUse hook ends at ${ms} ms, before the pulls at ${guard} ms`);
  }
  // A budget adds one read's limit once. The end check has the verdict of 100 s and the
  // pattern checks of 10 s besides.
  assert.ok(CHECK_MS >= QORY_READ_MS + 110000);
  const stops = [claude.Stop[0].hooks[0].timeout * 1000, codex.Stop,
    json('cursor/hooks.json').stop[0].timeout * 1000,
    json('copilot/hooks.json').agentStop[0].timeoutSec * 1000,
    json('gemini/settings.json').AfterAgent[0].hooks[0].timeout];
  for (const ms of stops) {
    assert.ok(ms > CHECK_MS, `an end hook ends at ${ms} ms, before the check at ${CHECK_MS} ms`);
  }
  // A Bash call of Claude Code with no timeout of its own: one read and the 120 s default.
  assert.equal(Number(env.BASH_DEFAULT_TIMEOUT_MS), QORY_READ_MS + 120000);
});

test('a pull that does not return ends in a refusal of the write, never in an allow', () => {
  // The pulls of one call share one budget: 200 ms of work and 300 ms of waiting. A pull that
  // does not return is stopped by the timeout that it got, 500 ms, and the clock moves by it.
  const run = (options, hang) => {
    const one = liftCase(options);
    const timed = fakeTime(one, { hang });
    const now = timed.clock.now();
    const answer = one.call(writeOf(one.a), 'claude', {}, { deadline: now + 200, wait: 300,
      now: timed.clock.now, spawn: timed.spawn });
    return { answer, pulls: timed.pulls, took: timed.clock.now() - now };
  };
  // The pull of the lock does not return: the lock cannot be read, and the write is denied.
  const lockRead = run({}, ['acceptance-lock']);
  assert.match(lockRead.answer, /did not finish in time/);
  assert.deepEqual(lockRead.pulls, [{ type: 'acceptance-lock', timeout: 500 }]);
  assert.equal(lockRead.took, 500);
  // The pull of the criteria does not return: the lock is read and the check stays locked.
  const target = run({}, ['acceptance-criteria']);
  firstLine(target.answer, LOCKED_START);
  assert.equal(target.pulls.at(-1).type, 'acceptance-criteria');
  assert.equal(target.pulls.at(-1).timeout, 500);
  assert.equal(target.took, 500);
  // A pull that returns in time lets the same call through.
  const quick = run({}, []);
  assert.equal(quick.answer, null);
});

test('a budget moves its deadline by the time of a wait, up to its cap, and reads no clock in it', () => {
  const clock = { at: 1e12, now: () => clock.at };
  const start = clock.at;
  // The deadline moves by the wait, and the clock is not read in it: the deadline is 300 ms
  // away and the wait 400 ms, so a read in the wait would be past it.
  const moved = budget(start + 300, 1000, clock.now);
  moved.waiting(() => {
    clock.at += 400;
    moved(1, true);
  });
  moved(1, true);
  // The move stops at the cap: 50 ms of 400 ms leave the deadline at 350 ms, before 400 ms.
  clock.at = start;
  const capped = budget(start + 300, 50, clock.now);
  capped.waiting(() => { clock.at += 400; });
  assert.throws(() => capped(1, true));
  // The default cap is far above 400 ms.
  clock.at = start;
  const free = budget(start + 300, undefined, clock.now);
  free.waiting(() => { clock.at += 400; });
  free(1, true);
  // Without a wait the deadline stays.
  clock.at = start;
  const plain = budget(start + 300, 1000, clock.now);
  clock.at += 400;
  assert.throws(() => plain(1, true));
  // A clock exactly on the deadline is not past it (the code throws at now > deadline + moved):
  // 300 ms passes, and 301 ms throws.
  clock.at = start + 300;
  budget(start + 300, 0, clock.now)(1, true);
  clock.at = start + 301;
  assert.throws(() => budget(start + 300, 0, clock.now)(1, true));
  // Two waits move it by their sum, up to the cap.
  clock.at = start;
  const twice = budget(start + 100, 500, clock.now);
  twice.waiting(() => { clock.at += 200; });
  twice.waiting(() => { clock.at += 200; });
  twice(1, true);
  twice.waiting(() => { clock.at += 300; });
  assert.throws(() => twice(1, true));
});

test('the lift pulls the criteria only when inputs.json of the harness home has a run ID', () => {
  // Catches: a lift that takes QORY_RUN_ID, which the hook needs to run, as the run's ID that
  // makes it pull the criteria.
  for (const qory of [null, { run_id: '' }]) {
    const log = path.join(working(), 'pulls.log');
    const bare = liftCase({}, { log });
    const home = next('home');
    if (qory) composed.runHome(home, qory);
    else composed.compose(home);
    const script = path.join(home, 'hooks', 'tool-guard.cjs');
    bare.call(writeOf(bare.a), 'claude', {}, { script });
    const pulls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [];
    assert.ok(!pulls.some((one) => one.startsWith('artifact pull acceptance-criteria')),
      JSON.stringify(pulls));
  }
});

test('the guard pulls only what the target needs, and gives a writer the command to run again', () => {
  // A person wrote the target: the lift pulls the index of the criteria and the target version,
  // and no questions, no lock and no other version, beside the two pulls of the lock read.
  const log = path.join(working(), 'pulls.log');
  const plain = liftCase({}, { log });
  assert.equal(plain.call(writeOf(plain.a)), null);
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split('\n'), [
    'artifact pull acceptance-lock', 'artifact pull acceptance-lock --version 1',
    'artifact pull acceptance-criteria', 'artifact pull acceptance-criteria --version 2']);
  // The run keeps the lock and the target of the lift in its cache: the next write pulls
  // nothing.
  assert.equal(plain.call(writeOf(plain.a)), null);
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 4);
  // A note links the approved version: the lift pulls the lock and the approved version, and
  // no questions.
  const noted = path.join(working(), 'pulls.log');
  const free = liftCase({ v2By: 'run', link: 'gd_1' }, { log: noted });
  assert.equal(free.call(writeOf(free.a)), null);
  assert.deepEqual(fs.readFileSync(noted, 'utf8').trim().split('\n'), [
    'artifact pull acceptance-lock', 'artifact pull acceptance-lock --version 1',
    'artifact pull acceptance-criteria', 'artifact pull acceptance-criteria --version 2']);
  // An answer links the approved version, with answered questions in the store: the pulls
  // are the same four.
  const earlyLog = path.join(working(), 'pulls.log');
  const early = liftCase({ v2By: 'run', link: 'an_1', recorded: true, answers: ['ac-4'],
    linkAt: '2026-11-14T09:00:00Z' }, { log: earlyLog });
  assert.equal(early.call(writeOf(early.a)), null);
  assert.deepEqual(fs.readFileSync(earlyLog, 'utf8').trim().split('\n'), [
    'artifact pull acceptance-lock', 'artifact pull acceptance-lock --version 1',
    'artifact pull acceptance-criteria', 'artifact pull acceptance-criteria --version 2']);
  // A version that a member approved and that is linked to an answer cannot change the target.
  const approvedLog = path.join(working(), 'pulls.log');
  const approved = liftCase({ approved: 2, v2By: 'run', link: 'an_1', recorded: true },
    { log: approvedLog });
  assert.equal(approved.call(writeOf(approved.a)), null);
  assert.deepEqual(fs.readFileSync(approvedLog, 'utf8').trim().split('\n'), [
    'artifact pull acceptance-lock', 'artifact pull acceptance-lock --version 1',
    'artifact pull acceptance-criteria', 'artifact pull acceptance-criteria --version 2']);
  // A pull of the lift that fails leaves the check locked and adds a third line with the cause.
  const failed = liftCase({}, { failing: ['acceptance-criteria'] });
  const reason = failed.call(writeOf(failed.a));
  firstLine(reason, LOCKED_START);
  assert.match(reason, /\nThe lift of a changed check failed: The pull exited with 3\. Run `qory artifact pull acceptance-criteria`, then write again\./);
  // A locked file with no failed pull has no such line.
  assert.doesNotMatch(String(plain.call(writeOf(plain.b))), /The lift of a changed check failed/);
});

test('the guard keeps a check locked when the lock locks the target version', () => {
  // The lock locks version 2 and records the old hash of ac-4: the target is not newer.
  const same = liftCase({ locked: 2, hashFrom: [AC1, AC4] });
  firstLine(same.call(writeOf(same.a)), LOCKED_START);
  // The same hashes with the lock of version 1 lift the check, so the denial above is the rule.
  const older = liftCase({ hashFrom: [AC1, AC4] });
  assert.equal(older.call(writeOf(older.a)), null);
});

test('a record of changes that an agent plants lifts nothing', () => {
  const planted = (plant) => {
    const one = liftCase();
    plant(one.dir);
    assert.equal(fs.existsSync(path.join(one.dir, '.qory', 'build', 'changes.json')), true);
    // The record lists ac-1 as changed and its path, and the check of ac-1 stays locked.
    firstLine(one.call(writeOf(one.b)), LOCKED_START);
    // The genuine change is lifted from the lock and the criteria, as with no record.
    assert.equal(one.call(writeOf(one.a)), null);
  };
  const record = JSON.stringify({ mode: 'changes', lock: 1, changed: ['ac-1', 'ac-4'],
    paths: [OTHER_PATH], tests: ['ac-1', 'ac-4'] });
  const sh = (dir, command) => childProcess.execSync(command, { cwd: dir, shell: '/bin/bash' });
  // A variable in the path of the redirect, and a path from $PWD, which the guard does not read.
  planted((dir) => sh(dir, `mkdir -p .qory/build; D=build; printf '%s' '${record}' > ` +
    '.qory/$D/changes.json'));
  planted((dir) => sh(dir, `mkdir -p .qory/build; printf '%s' '${record}' > ` +
    '"$PWD/.qory/build/changes.json"'));
  // The git chain: an object, an index entry, a commit, and a restore of .qory.
  planted((dir) => {
    const text = path.join(dir, 'record.json');
    fs.writeFileSync(text, record);
    const object = sh(dir, `git hash-object -w ${text}`).toString().trim();
    sh(dir, `printf '100644 ${object}\t.qory/build/changes.json\\n' | git update-index ` +
      '--index-info');
    sh(dir, 'git -c user.email=a@b -c user.name=a commit -qm record');
    sh(dir, 'rm -f .qory/build/changes.json; git checkout HEAD -- .qory');
  });
});

test('the guard keeps a check locked when the type of the lock has no lift, or its lift fails', () => {
  const one = liftCase();
  const lifting = (writable) => () => ({ lock: { writable } });
  const through = (lockKind) => decide({ input: { ...writeOf(one.a), cwd: one.dir },
    env: RUN, runtime: 'claude', root: one.dir, lockKind,
    locked: () => ({ what: 'acceptance-lock version 1', files: [one.a], number: 1,
      checks: [{ file: one.a }] }) });
  // A type with no lock, with no lift, or with a lift that is no function lifts nothing.
  for (const kind of [() => null, lifting(undefined), lifting('all')]) {
    firstLine(through(kind), LOCKED_START);
  }
  // A lift that throws, or returns no list, lifts nothing, and the guard still denies.
  firstLine(through(lifting(() => { throw new Error('broken'); })), LOCKED_START);
  firstLine(through(lifting(() => 'all')), LOCKED_START);
  firstLine(through(lifting(() => [42, null])), LOCKED_START);
  // A lift that names the file lifts it, so each denial above comes from the lift alone.
  assert.equal(through(lifting(({ checks }) => checks.map((check) => check.file))), null);
});

test('the guard denies the verb changes to an agent only through the type of the lock', () => {
  const { dir } = liftCase();
  const verb = path.join(HOOKS, '..', 'skills', 'running-a-workflow', 'checks.cjs');
  const command = `node ${verb} changes`;
  const run = (lockKind) => decide({ input: { ...claude('Bash', { command }, WRITER),
    cwd: dir }, env: RUN, runtime: 'claude', root: dir, lockKind, locked: () => ({ files: [] }) });
  assert.equal(run(() => null), null);
  assert.equal(run(() => ({ lock: { refused: () => { throw new Error('broken'); } } })), null);
  assert.equal(run(() => ({ lock: { refused: () => 7 } })), null);
  firstLine(run(() => ({ lock: { refused: () => 'Stop. ' } })), 'Stop.');
});

test('on Codex the guard lifts a changed check for the role acceptance-check-writer only', () => {
  const home = next('home');
  fs.mkdirSync(path.join(home, 'codex', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(home, 'codex', 'agents', 'acceptance-check-writer.toml'), '');
  const one = liftCase();
  const run = (agent) => one.call(codex('apply_patch', patch(CHECK_PATH), agent), 'codex',
    { QORY_HARNESS_HOME: home });
  assert.equal(run('acceptance-check-writer'), null);
  firstLine(run('default'), 'Leave the locked file as it is');
  // A role with no file in the home is no writer of the checks.
  firstLine(run('check-reviewer'), 'Leave the locked file as it is');
});

// rolesGuardHome returns a harness home of the run run_1, with modules/core and
// modules/software-factory linked to the source, hooks/ linked to the hooks of core, an
// inputs.json with that run, and roles.json with rows, each
// { role, agent } with the role without agents/, as qory writes them; a string text replaces
// the file, and null makes it a folder. script is the path of a hook of that home, as the
// runtime starts it.
function rolesGuardHome(rows, text) {
  const home = next('home');
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  for (const module of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, module), path.join(home, 'modules', module));
  }
  fs.symlinkSync(HOOKS, path.join(home, 'hooks'));
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run_1' } }));
  const roles = path.join(home, 'roles.json');
  if (text === null) fs.mkdirSync(roles);
  else {
    fs.writeFileSync(roles, text ?? JSON.stringify({ roles: rows
      .map(({ role, agent }) => ({ role: `agents/${role}`, agent, from: 'bind' })) }));
  }
  return { home, script: path.join(home, 'hooks', 'tool-guard-claude.cjs') };
}

// In a run that a person starts, qory writes inputs.json in the harness home with qory.run_id,
// qory.start_artifacts "" and no destinations: the guard reads the run and pulls the lock from
// it, as in a run that Qory Apiary dispatched.
test('the guard reads the lock in a run that a person starts', () => {
  const one = liftCase();
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(one.home, 'inputs.json'), 'utf8')),
    { qory: { run_id: 'run_1', harness_extensions: {}, start_commits: [], start_artifacts: '' } });
  // The guard pulled and read the lock: the main session stays denied, and the writer gets the
  // lift of the changed criterion.
  firstLine(one.call(writeOf(one.a, null)), LOCKED_START);
  firstLine(one.call(writeOf(one.b)), LOCKED_START);
  assert.equal(one.call(writeOf(one.a)), null);
});

// A stack or a checkout may bind the role check-writer to another agent in roles.json of the
// harness home that the hook runs from: the lift follows that agent, and the factory's writer
// no longer gets it. A QORY_HARNESS_HOME of another home changes nothing.
test('the guard lifts a changed check for the agent that roles.json binds to check-writer', () => {
  const bound = rolesGuardHome([{ role: 'check-writer', agent: 'typed-check-writer' }]);
  const decoy = rolesGuardHome([{ role: 'check-writer', agent: 'decoy-check-writer' }]);
  const one = liftCase();
  // The decoy is in the env of the call and in the env of this process alike.
  const run = (agent, home = bound, file = one.a) => {
    const before = process.env.QORY_HARNESS_HOME;
    process.env.QORY_HARNESS_HOME = decoy.home;
    try {
      return one.call(writeOf(file, agent), 'claude', { QORY_HARNESS_HOME: decoy.home },
        { script: home.script });
    } finally {
      if (before === undefined) delete process.env.QORY_HARNESS_HOME;
      else process.env.QORY_HARNESS_HOME = before;
    }
  };
  assert.equal(run('harness:typed-check-writer'), null);
  firstLine(run(WRITER), LOCKED_START);
  firstLine(run('harness:decoy-check-writer'), LOCKED_START);
  // The locked check of an unchanged criterion stays locked for the bound agent.
  firstLine(run('harness:typed-check-writer', bound, one.b), LOCKED_START);
  // A roles.json that is no JSON lifts nothing.
  const broken = rolesGuardHome([], '{');
  firstLine(run('harness:typed-check-writer', broken), LOCKED_START);
  firstLine(run(WRITER, broken), LOCKED_START);
  // Nor does a roles.json that cannot be read, such as a folder.
  const folder = rolesGuardHome([], null);
  for (const agent of ['harness:typed-check-writer', WRITER]) {
    firstLine(run(agent, folder), LOCKED_START);
  }
  // A hook in no home binds nothing: the writer of software-factory lifts, whatever
  // QORY_HARNESS_HOME is set to. Its modules/core has no qory-module.yaml, so it is no home.
  const top = next('no-home');
  fs.mkdirSync(path.join(top, 'modules', 'core', 'skills'), { recursive: true });
  fs.symlinkSync(path.join(MODULES, 'core', 'skills', 'running-a-workflow'),
    path.join(top, 'modules', 'core', 'skills', 'running-a-workflow'));
  fs.symlinkSync(path.join(MODULES, 'software-factory'),
    path.join(top, 'modules', 'software-factory'));
  fs.symlinkSync(HOOKS, path.join(top, 'hooks'));
  const homeless = { script: path.join(top, 'hooks', 'tool-guard-claude.cjs') };
  assert.equal(run(WRITER, homeless), null);
  firstLine(run('harness:typed-check-writer', homeless), LOCKED_START);
  // A home whose inputs.json has no qory.run_id: the guard names the file to restore and the
  // cause, not a verb of checks.cjs.
  const faulty = rolesGuardHome([{ role: 'check-writer', agent: 'typed-check-writer' }]);
  fs.writeFileSync(path.join(faulty.home, 'inputs.json'), JSON.stringify({ qory: {} }));
  for (const agent of [WRITER, 'harness:typed-check-writer']) {
    assert.equal(run(agent, faulty), 'Restore $QORY_HARNESS_HOME/inputs.json, then try again: ' +
      'the guard could not read the lock.\ninputs.json has no member qory.run_id, which qory ' +
      'writes, so the start of the run is unknown.');
  }
});

test('the guard denies the verb changes to an agent, and lets the main session run it', () => {
  const { dir, call } = liftCase();
  const verb = path.join(HOOKS, '..', 'skills', 'running-a-workflow', 'checks.cjs');
  for (const command of [`node ${verb} changes`, `cd ${dir} && node ${verb} changes`,
    `node "${verb}" 'changes'`]) {
    firstLine(call(claude('Bash', { command }, WRITER)),
      'Run checks.cjs changes in the main session, not in an agent.');
  }
  assert.equal(call(claude('Bash', { command: `node ${verb} changes` })), null);
  assert.equal(call(claude('Bash', { command: `node ${verb} check build-plan x.md` }, WRITER)),
    null);
});

// changeHome returns the home of rolesGuardHome with rows, and a module fake whose
// change-commands.json has text, or the rows of a fake tool, fake-pm.
function changeHome(rows = [], text) {
  const home = rolesGuardHome(rows);
  fs.mkdirSync(path.join(home.home, 'modules', 'fake'));
  fs.writeFileSync(path.join(home.home, 'modules', 'fake', 'change-commands.json'), text ??
    JSON.stringify([
      { name: 'add', when: ['fake.lock'], command: 'fake-pm add',
        arguments: { pattern: '[a-z-]+', max: 2 }, writes: ['manifest.json', 'fake.lock'] },
      { name: 'generate', when: ['fake.lock'], command: 'fake-pm exec fake-gen generate',
        writes: ['migrations/**'] },
    ]));
  return home;
}

const CHANGE_VERB = 'Leave checks.cjs command to the developer and the debugger.';

test('the guard lets only the developer and the debugger run the verb command', () => {
  const { call } = liftCase();
  const verb = path.join(HOOKS, '..', 'skills', 'running-a-workflow', 'checks.cjs');
  const home = changeHome();
  const run = (agent, command = `node ${verb} command add left-pad --inputs in.json`,
    where = home) => call(claude('Bash', { command }, agent), 'claude', {},
    { script: where.script });
  assert.equal(run('harness:software-developer'), null);
  assert.equal(run('harness:software-debugger'), null);
  for (const agent of [undefined, WRITER, 'harness:code-reviewer', 'software-developer']) {
    firstLine(run(agent), CHANGE_VERB);
  }
  firstLine(run('harness:code-reviewer', `cd /tmp && node "${verb}" 'command' add x`),
    CHANGE_VERB);
  // The verb commands of the check commands is another verb.
  assert.equal(run(undefined, `node ${verb} commands --inputs in.json`), null);
  // roles.json binds the role to another agent: that agent runs the verb, and the default
  // agent no longer does.
  const bound = changeHome([{ role: 'developer', agent: 'typed-developer' }]);
  assert.equal(run('harness:typed-developer', undefined, bound), null);
  firstLine(run('harness:software-developer', undefined, bound), CHANGE_VERB);
  assert.equal(run('harness:software-debugger', undefined, bound), null);
  // A roles.json that cannot be read lets no agent run it.
  const broken = rolesGuardHome([], '{');
  fs.mkdirSync(path.join(broken.home, 'modules', 'fake'));
  firstLine(run('harness:software-developer', undefined, broken), CHANGE_VERB);
});

test('on Codex the guard holds the verb command and the change rows the same way', () => {
  const { call } = liftCase();
  const verb = path.join(HOOKS, '..', 'skills', 'running-a-workflow', 'checks.cjs');
  const home = changeHome();
  fs.mkdirSync(path.join(home.home, 'codex', 'agents'), { recursive: true });
  for (const name of ['software-developer', 'code-reviewer']) {
    fs.writeFileSync(path.join(home.home, 'codex', 'agents', `${name}.toml`), '');
  }
  const run = (command, agent) => call(codex('Bash', { command }, agent), 'codex',
    { QORY_HARNESS_HOME: home.home }, { script: home.script });
  const verbCall = `node ${verb} command add left-pad --inputs in.json`;
  assert.equal(run(verbCall, 'software-developer'), null);
  for (const agent of [undefined, 'code-reviewer', 'software-debugger']) {
    // software-debugger has no role file in this home, so the guard reads no name for it.
    firstLine(run(verbCall, agent), CHANGE_VERB);
  }
  for (const agent of [undefined, 'software-developer']) {
    firstLine(run('fake-pm add x', agent), 'Run checks.cjs command add in place of fake-pm add.');
  }
});

test('the guard denies the command of a change row run directly by any other agent', () => {
  const { call } = liftCase();
  const home = changeHome();
  const run = (command, agent) => call(claude('Bash', { command }, agent), 'claude', {},
    { script: home.script });
  const ADD = 'Run checks.cjs command add in place of fake-pm add.';
  for (const command of ['fake-pm add left-pad', 'fake-pm   add', '/opt/bin/fake-pm add x',
    'env CI=1 fake-pm add x', 'FOO=1 fake-pm add x', 'cd sub && fake-pm add x',
    "sh -c 'fake-pm add x'", '"fake-pm" add x', 'fake-pm --dir=web add x',
    'fake-pm -w --silent add x', 'ls && /opt/fake-pm add x', 'fake-pm --filter web add x',
    'fake-pm -C dir add x']) {
    for (const agent of [undefined, 'harness:software-developer', WRITER]) {
      firstLine(run(command, agent), ADD);
    }
  }
  firstLine(run('fake-pm exec fake-gen generate --name x', 'harness:software-developer'),
    'Run checks.cjs command generate in place of fake-pm exec fake-gen generate.');
  // Other words of the tool, the words of a row in another order, as the argument of another
  // program or in a quoted text, a word of the row after another word, and the verb itself,
  // are no change command.
  const checks = path.join(HOOKS, '..', 'skills', 'running-a-workflow', 'checks.cjs');
  for (const command of ['fake-pm list', 'fake-pm exec fake-gen check', 'fake-pm',
    'add fake-pm', 'echo fake-pm add', 'git commit -m "Use fake-pm to add zod"',
    `node ${checks} film record --cause "fake-pm could not add the package"`,
    'grep -rn "fake-pm add" docs', 'fake-pm test -- add', 'fake-pm note "please add x"',
    `node ${checks} command add x`]) {
    assert.equal(run(command, 'harness:software-developer'), null, command);
  }
  // With no module that offers change commands, nothing is denied by this rule.
  assert.equal(call(claude('Bash', { command: 'fake-pm add x' }), 'claude', {},
    { script: rolesGuardHome([]).script }), null);
  // A change-commands.json that cannot be read denies the shell, with its fix, but a call that
  // runs only checks.cjs, so that the session can still end.
  const bad = changeHome([], '[');
  const badRun = (command) => call(claude('Bash', { command }), 'claude', {},
    { script: bad.script });
  firstLine(badRun('ls'), 'Write change-commands.json of the module fake as valid JSON.');
  assert.equal(badRun(`node ${checks} report --inputs in.json`), null);
  firstLine(badRun(`node ${checks} report --inputs in.json && ls`),
    'Write change-commands.json of the module fake as valid JSON.');
});

test('criteria-checker runs the command of a change row directly, and never the verb', () => {
  // Catches: a criterion on an install that the agent cannot check, with any package manager.
  const { call } = liftCase();
  const verb = path.join(HOOKS, '..', 'skills', 'running-a-workflow', 'checks.cjs');
  const rows = ['pnpm', 'package-managers'].flatMap((name) => JSON.parse(fs.readFileSync(
    path.join(MODULES, 'software-factory', 'plugins', name, 'change-commands.json'), 'utf8')));
  const home = changeHome([], JSON.stringify(rows));
  fs.mkdirSync(path.join(home.home, 'codex', 'agents'), { recursive: true });
  for (const name of ['criteria-checker', 'software-developer', 'verification-reviewer']) {
    fs.writeFileSync(path.join(home.home, 'codex', 'agents', `${name}.toml`), '');
  }
  const onClaude = (command, agent) => call(claude('Bash', { command }, agent), 'claude', {},
    { script: home.script });
  const onCodex = (command, agent) => call(codex('Bash', { command }, agent), 'codex',
    { QORY_HARNESS_HOME: home.home }, { script: home.script });
  for (const command of ['pnpm install --frozen-lockfile', 'yarn install', 'bun install',
    'mix deps.get']) {
    const inCopy = `cd /tmp/copy && ${command}`;
    assert.equal(onClaude(inCopy, 'harness:criteria-checker'), null, command);
    assert.equal(onCodex(inCopy, 'criteria-checker'), null, command);
    // A project's agent of the same name has no name of the harness.
    for (const agent of [undefined, 'harness:software-developer', 'harness:verification-reviewer',
      'criteria-checker']) {
      assert.match(onClaude(inCopy, agent) || '', /^Run checks\.cjs command /, command);
    }
    for (const agent of [undefined, 'software-developer', 'verification-reviewer']) {
      assert.match(onCodex(inCopy, agent) || '', /^Run checks\.cjs command /, command);
    }
  }
  const run = `node ${verb} command lock-yarn --inputs in.json`;
  firstLine(onClaude(run, 'harness:criteria-checker'), CHANGE_VERB);
  firstLine(onCodex(run, 'criteria-checker'), CHANGE_VERB);
  assert.equal(onClaude('cd /tmp/copy && npm ci', 'harness:criteria-checker'), null);
});

test('the developer may delete a file of the checkout that no lock lists', () => {
  // Catches: a guard that denies the developer `rm` of a file in the checkout, and an agent file
  // that does not allow that command.
  const { call } = liftCase();
  const home = changeHome();
  assert.equal(call(claude('Bash', { command: 'rm src/old.test.ts' },
    'harness:software-developer'), 'claude', {}, { script: home.script }), null);
  const agent = fs.readFileSync(path.join(MODULES, 'software-factory', 'agents',
    'software-developer.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(agent.includes('You run no command, except `rm <path>` on a file that the step ' +
    'deletes,'));
});

test('the guard names the row that qory.yaml picks for a name that two modules offer', () => {
  const { dir, call } = liftCase();
  const home = changeHome();
  fs.mkdirSync(path.join(home.home, 'modules', 'example-repo'));
  fs.writeFileSync(path.join(home.home, 'modules', 'example-repo', 'change-commands.json'),
    JSON.stringify([{ name: 'add', when: ['fake.lock'], command: 'fake-pm --filter=app add',
      arguments: { pattern: '[a-z-]+', max: 1 }, writes: ['fake.lock'] }]));
  const run = (command) => call(claude('Bash', { command }, 'harness:software-developer'),
    'claude', {}, { script: home.script });
  // With no pick, each row is denied with its words.
  firstLine(run('fake-pm add x'), 'Run checks.cjs command add in place of fake-pm add.');
  // The pick, read from the harness report as the verb reads it from inputs.json.
  fs.writeFileSync(path.join(dir, '.qory', 'harness-report.json'), JSON.stringify({
    extensions: { 'software-factory': { change_commands: { add: 'example-repo' } } } }));
  const both = run('fake-pm add x');
  firstLine(both, 'Run checks.cjs command add in place of fake-pm add.');
  assert.match(both.split('\n')[1], new RegExp('^For this repository, it runs ' +
    'fake-pm --filter=app add, the row of example-repo\\. '));
  firstLine(run('fake-pm --filter=app add x'), 'Run checks.cjs command add in place of ');
  // A pick of a module with no such row names no row: the verb reports it.
  fs.writeFileSync(path.join(dir, '.qory', 'harness-report.json'), JSON.stringify({
    extensions: { 'software-factory': { change_commands: { add: 'absent' } } } }));
  assert.match(run('fake-pm add x').split('\n')[1], /^Only that verb runs/);
});

test('the guard denies a spelling of a change row that the row lists', () => {
  const { call } = liftCase();
  const home = changeHome([], JSON.stringify([{ name: 'add', when: ['fake.lock'],
    command: 'fake-pm add', spellings: ['install', 'i'], writes: ['fake.lock'] }]));
  const run = (command) => call(claude('Bash', { command }, 'harness:software-developer'),
    'claude', {}, { script: home.script });
  for (const command of ['fake-pm i x', 'fake-pm --silent install', 'fake-pm -F web install']) {
    firstLine(run(command), 'Run checks.cjs command add in place of fake-pm add.');
  }
  assert.equal(run('fake-pm info x'), null);
});

test('the guard denies a write of the record by the writer', () => {
  const { dir, call } = liftCase();
  const record = path.join(dir, '.qory', 'build', 'changes.json');
  firstLine(call(claude('Write', { file_path: record, content: '{}' }, WRITER)),
    'Leave .qory/build/ as it is');
  firstLine(call(claude('Bash', { command: `echo {} > ${record}` }, WRITER)),
    'Leave .qory/build/ as it is');
});

test('the guard locks no file of a stored lock that the schema of its type refuses', () => {
  // Catches: a stored lock with a member that the schema does not have, which the guard
  // reads as the lock of the work item, so that the writer of the first lock cannot write
  // its checks, or which the guard cannot read, so that it denies each write.
  const script = path.join(harnessHome(), 'hooks', 'tool-guard-claude.cjs');
  // Each read starts with no cache of the lock in WORK, which an earlier read leaves.
  const read = (store) => {
    lockCache.invalidate(fs.realpathSync(WORK));
    return lockedFiles({ root: WORK, env: fakeQory(store), script, spawn: viaSh });
  };
  assert.deepEqual(read(server({ earlier: [] })), { files: [] });
  // A stored lock that the schema passes locks its check.
  const lock = read(server());
  assert.deepEqual(lock.checks.map((entry) => path.relative(WORK, entry.file)), [CHECK_PATH],
    JSON.stringify(lock));
});

// ---- A hard link to a locked file ---------------------------------------------------------------

test('the guard keeps a lifted check locked when its file is also the file of a kept check', () => {
  // Catches: a write through the lifted path of a changed criterion's check whose file is a
  // hard link of the check of an unchanged criterion, which changes the locked bytes of both.
  const one = liftCase();
  assert.equal(one.call(writeOf(one.a)), null);
  fs.rmSync(one.b);
  fs.linkSync(one.a, one.b);
  firstLine(one.call(writeOf(one.b)), 'Leave the locked file as it is');
  firstLine(one.call(writeOf(one.a)), 'Leave the locked file as it is');
});

test('the guard denies a write to a hard link of a locked file, also after the lift ended', () => {
  const one = liftCase();
  const notes = path.join(one.dir, 'notes.txt');
  // The lift is on for the check of ac-4: the writer links it, and writes it.
  assert.equal(one.call(writeOf(one.a)), null);
  childProcess.execFileSync('ln', [one.a, notes]);
  // Another file that has a second link, and a name that does not exist yet, stay open.
  const pair = path.join(one.dir, 'pair-1.txt');
  fs.writeFileSync(pair, 'x');
  fs.linkSync(pair, path.join(one.dir, 'pair-2.txt'));
  const free = (file) => assert.equal(one.call(writeOf(file, 'harness:implementer')), null, file);
  free(path.join(one.dir, 'pair-2.txt'));
  free(path.join(one.dir, 'fresh.txt'));
  // The main session locked again: the check is locked and the link is the same file.
  const locked = (file, agent = 'harness:implementer') => firstLine(one.call(writeOf(file, agent)),
    'Leave the locked file as it is');
  locked(one.b);
  fs.linkSync(one.b, path.join(one.dir, 'notes-b.txt'));
  locked(path.join(one.dir, 'notes-b.txt'));
  locked(path.join(one.dir, 'notes-b.txt'), 'harness:implementer');
  firstLine(one.call(claude('Edit', { file_path: path.join(one.dir, 'notes-b.txt') }, WRITER)),
    'Leave the locked file as it is');
  // A shell write through the link is a write of the locked file.
  for (const command of ['echo x > notes-b.txt', 'cp /etc/hosts notes-b.txt',
    'printf x | tee notes-b.txt', 'sed -i "" s/x/y/ notes-b.txt']) {
    firstLine(one.call(claude('Bash', { command }, 'harness:implementer')),
      'Leave the locked file as it is');
  }
  // A read through the link stays allowed.
  assert.equal(one.call(claude('Bash', { command: 'cat notes-b.txt' }, 'harness:implementer')),
    null);
  // A hard link outside the working folder is the locked file too. A file there with one link,
  // or with a second link to a file that is not locked, stays open.
  const outside = next('outside');
  fs.mkdirSync(outside);
  fs.linkSync(one.b, path.join(outside, 'b.txt'));
  fs.writeFileSync(path.join(outside, 'one.txt'), 'x');
  fs.writeFileSync(path.join(outside, 'two-1.txt'), 'x');
  fs.linkSync(path.join(outside, 'two-1.txt'), path.join(outside, 'two-2.txt'));
  locked(path.join(outside, 'b.txt'));
  firstLine(one.call(claude('Edit', { file_path: path.join(outside, 'b.txt') }, WRITER)),
    'Leave the locked file as it is');
  for (const file of ['one.txt', 'two-2.txt', 'fresh.txt']) free(path.join(outside, file));
  // A path whose folder is a file names no file and stays open; a path that the guard cannot
  // read, as in a folder with no rights, can be a hard link, so the guard checks the lock.
  fs.writeFileSync(path.join(outside, 'plain.txt'), 'x');
  free(path.join(outside, 'plain.txt', 'x'));
  if (!(process.getuid && process.getuid() === 0)) {
    const shut = path.join(outside, 'shut');
    fs.mkdirSync(shut);
    fs.linkSync(one.b, path.join(shut, 'b.txt'));
    fs.chmodSync(shut, 0);
    try {
      locked(path.join(shut, 'b.txt'));
    } finally {
      fs.chmodSync(shut, 0o755);
    }
  }
  // A shell write to that link is a write of the locked file, for an agent and the main session.
  for (const command of [`echo x > ${outside}/b.txt`, `cp /etc/hosts ${outside}/b.txt`]) {
    firstLine(one.call(claude('Bash', { command }, 'harness:implementer')),
      'Leave the locked file as it is');
    firstLine(one.call(claude('Bash', { command })), 'Leave the locked file as it is');
  }
  assert.equal(one.call(claude('Bash', { command: `echo x > ${outside}/one.txt` },
    'harness:implementer')), null);
});

test('the guard denies a write when it cannot tell whether the path is a locked file', () => {
  if (process.getuid && process.getuid() === 0) return;
  const one = liftCase();
  fs.linkSync(one.b, path.join(one.dir, 'notes-b.txt'));
  const sealed = path.join(one.dir, 'sealed');
  fs.mkdirSync(sealed);
  fs.writeFileSync(path.join(sealed, 'x.txt'), 'x');
  fs.chmodSync(sealed, 0);
  try {
    firstLine(one.call(writeOf(path.join(sealed, 'x.txt'), 'harness:implementer')),
      'Leave the locked file as it is');
  } finally {
    fs.chmodSync(sealed, 0o755);
  }
  // A locked file that cannot be read denies each write below the working folder.
  const hidden = path.join(sealed, 'x.txt');
  fs.chmodSync(sealed, 0);
  try {
    firstLine(decide({ input: { ...writeOf(path.join(one.dir, 'fresh.txt'), 'harness:implementer'),
      cwd: one.dir }, env: RUN, runtime: 'claude', root: one.dir,
    locked: () => ({ what: 'acceptance-lock version 1', files: [hidden], number: 1 }) }),
    'Leave the locked file as it is');
  } finally {
    fs.chmodSync(sealed, 0o755);
  }
});

test('the guard denies a redirect to a brace list of more than one word, as zsh writes each word', () => {
  const start = 'Write each file with a separate redirect.';
  for (const command of ['echo y > checks/{b,}.check.ts', 'echo y >> notes/{a,b}.txt',
    'echo y 2> notes/{a,b}.txt', 'echo y > notes/{1..3}.txt', "sh -c 'echo y > notes/{a,b}.txt'",
    'echo y | tee notes/x > notes/{a,b}.txt']) {
    firstLine(guard(claude('Bash', { command }, 'implementer')), start);
  }
  // A brace group of one word, a quoted or escaped brace and no brace write one path.
  // The file that a brace of one word expands to is the file of the redirect.
  for (const command of [`echo y > ${CHECK_PATH.replace('.ts', '.{t..t}s')}`,
    `echo y > ${CHECK_PATH.replace('checks', '{c..c}hecks')}`]) {
    firstLine(guard(claude('Bash', { command }, 'implementer')), 'Leave the locked file as it is');
    firstLine(guard(claude('Bash', { command })), 'Leave the locked file as it is');
  }
  for (const command of ['echo y > notes/{a}.txt', 'echo y > notes/{1..1}.txt',
    'echo y > "notes/{a,b}.txt"', 'echo y > notes/\\{a,b\\}.txt', 'echo y > notes/a.txt',
    'echo {a,b}']) {
    assert.equal(guard(claude('Bash', { command }, 'implementer')), null, command);
  }
  // The body of a here-document is text for cat and tee, quoted or not, up to a line that could
  // run a command; the redirect of the command line and a command in the body are read.
  const body = 'run: x > notes/{a,b}.txt';
  for (const command of [`cat <<EOF > out.md\n${body}\nEOF`, `cat <<'EOF' > out.md\n${body}\nEOF`,
    `cat > out.md <<EOF\n${body}\nEOF`, `tee out.md <<EOF\n${body}\nEOF`]) {
    assert.equal(guard(claude('Bash', { command }, 'implementer')), null, command);
  }
  for (const command of ['cat <<EOF > notes/{a,b}.txt\nx\nEOF',
    `cat <<EOF > out.md\n$(echo y > notes/{a,b}.txt)\nEOF`,
    `cat <<EOF > out.md\nfirst\n$(\n${body.replace('run: x', 'echo y')}\n)\nEOF`,
    // Arithmetic in ${...} or $[...] can run the command in the value of a variable, so the
    // lines from there on are read.
    `cat <<EOF > out.md\nfirst\n\${y:x}\n${body}\nEOF`, `cat <<EOF > out.md\n$[x]\n${body}\nEOF`,
    `bash <<EOF\n${body.replace('run: x', 'echo y')}\nEOF`]) {
    firstLine(guard(claude('Bash', { command }, 'implementer')), start);
  }
  // The rule reads the main session too.
  firstLine(guard(claude('Bash', { command: 'echo y > notes/{a,b}.txt' })), start);
});

test('a write to .qory/build/ is denied, on Claude Code and on Codex', () => {
  const ledger = path.join(WORK, '.qory', 'build', 'x.json');
  const start = 'Leave .qory/build/ as it is: the tool guard keeps the cache of the lock there.';
  firstLine(guard(claude('Write', { file_path: ledger, content: '{}' }, 'implementer')), start);
  firstLine(guard(codex('apply_patch', patch('.qory/build/x.json'), 'default')), start);
  firstLine(guard(claude('Bash', { command: 'echo {} > .qory/build/x.json' })), start);
  firstLine(guard(codex('Bash', { command: 'rm -rf .qory/build' })), start);
  for (const command of ['rm -rf .qory', 'mv .qory /tmp/old-qory', 'rm -rf ./x/../.qory/build',
    'cp a .qory//build/x.json', 'env rm -rf .qory', 'rm -rf .', `rm -rf ${WORK}`]) {
    firstLine(guard(codex('Bash', { command }, 'default')), start);
  }
  assert.equal(guard(codex('Bash', { command: 'rm -rf .qory/artifacts/a.md' }, 'default')),
    null);
  firstLine(guard(codex('Bash', { command: `rm -rf ${path.join(WORK, '.qory', 'build')}` })),
    start);
  firstLine(guard(codex('Bash', { command: 'echo {}>.qory/build/x.json' })), start);
  assert.equal(guard(codex('Bash', { command: 'cat .qory/build/x.json' })), null);
});

test('an agent in the background is denied on Claude Code; an agent starts on Codex', () => {
  const agent = { description: 'Write the spec', prompt: 'Write it.',
    subagent_type: 'spec-writer' };
  for (const tool of ['Agent', 'Task']) {
    for (const value of [true, 'true']) {
      firstLine(guard(claude(tool, { ...agent, run_in_background: value })),
        'Start the agent with run_in_background false, or leave the key out.');
    }
    assert.equal(guard(claude(tool, { ...agent, run_in_background: false })), null);
    assert.equal(guard(claude(tool, agent)), null);
  }
  // The calls that Codex sends, by model: it has no agent in the foreground, so each runs.
  for (const tool of [...CODEX_STARTS, MCP_SPAWN]) {
    assert.equal(guard(codex(tool, { message: 'say done' })), null, tool);
  }
});

test('agents and the main session start agents, and the background rule comes first', () => {
  // Agents and the main session start agents.
  for (const type of ['harness:spec-writer', 'implementer', 'harness:reviewer-helper']) {
    assert.equal(guard(claude('Agent', { prompt: 'x' }, type)), null, type);
    for (const tool of [...CODEX_STARTS, MCP_SPAWN]) {
      assert.equal(guard(codex(tool, { message: 'x' }, type)), null, `${tool} ${type}`);
    }
  }
  assert.equal(guard(claude('Agent', { prompt: 'x' })), null);
  // The background rule still comes first.
  firstLine(guard(claude('Agent', { prompt: 'x', run_in_background: true },
    'harness:code-reviewer')), 'Start the agent with run_in_background false');
});

test('no rule covers qory.yaml, .qory/ outside .qory/build/, the hooks or the modules', () => {
  for (const file of ['qory.yaml', '.qory/harness/claude/settings.json', '.qory/artifacts/a.md',
    'hooks/tool-guard.cjs', 'modules/core/hooks/tool-guard.cjs', 'modules/x/qory-module.yaml']) {
    assert.equal(guard(claude('Write', { file_path: path.join(WORK, file) }, 'implementer')), null,
      file);
    assert.equal(guard(codex('apply_patch', patch(file), 'default')), null, file);
    assert.equal(guard(codex('Bash', { command: `echo x > ${file}` })), null, file);
  }
});

test('outside a run the guard denies nothing', () => {
  assert.equal(guard(claude('Write', { file_path: LOCKED }), { HOME: os.homedir() }), null);
  assert.equal(guard(codex('spawn_agent', { message: 'say done' }), {}), null);
});

test('a lock that cannot be read denies a write below the working folder', () => {
  const input = claude('Write', { file_path: path.join(WORK, 'src', 'a.ts') }, 'implementer');
  const reason = decide({ input, env: RUN, root: WORK, locked: () => ({ type: 'acceptance-lock',
    problem: 'qory exited with 1.' }) });
  assert.equal(firstLine(reason, 'Run `qory artifact pull acceptance-lock`, then try again')
    .split('\n')[1], 'qory exited with 1.');
  // A write outside the working folder reads no lock.
  assert.equal(decide({ input: claude('Write', { file_path: '/tmp/qory-artifacts/a.md' }, 'w'),
    root: WORK,
    env: RUN, locked: () => assert.fail('the lock is read') }), null);
});

// On a disk that ignores case, such as the default disk of macOS, WORK in upper case is WORK.
const CASELESS = (() => {
  try {
    return fs.realpathSync.native(WORK.toUpperCase()) === fs.realpathSync.native(WORK);
  } catch {
    return false;
  }
})();

test('on a disk that ignores case, a path in another case is the same path', { skip:
  CASELESS ? false : 'the disk of the temporary folder reads case' }, () => {
  const start = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  const upper = CHECK_PATH.toUpperCase();
  firstLine(guard(claude('Edit', { file_path: path.join(WORK, upper) }, 'implementer')), start);
  firstLine(guard(codex('apply_patch', patch(upper), 'default')), start);
  firstLine(guard(codex('Bash', { command: `echo x > ${upper}` }, 'default')), start);
  // .qory/build/ does not exist yet in WORK.
  const built = 'Leave .qory/build/ as it is';
  firstLine(guard(claude('Write', { file_path: path.join(WORK, '.QORY', 'Build', 'a.json') },
    'implementer')), built);
  firstLine(guard(codex('Bash', { command: 'rm -rf .Qory/Build' }, 'default')), built);
  // The artifact folder in another case is still the artifact folder.
  assert.equal(guard(claude('Write', { file_path: path.join(WORK, '.QORY', 'Artifacts',
    'points.json') })), null);
});

test('foldCase reads names as APFS does: one case, ſ as s, ß as ss, both forms of é',
  () => {
    const { foldCase } = require(path.join(HOOKS, 'reports-guard.cjs'));
    for (const [one, other] of [['STEP', 'step'], ['\u017f', 's'], ['\u00df', 'ss'],
      ['\u1e9e', 'ss'], ['\ufb06', 'st'], ['\u212a', 'k'], ['\u03c2', '\u03c3'],
      ['caf\u00e9', 'cafe\u0301'], ['\u01c5', '\u01c6'], ['\u0130', 'i\u0307']]) {
      assert.equal(foldCase(one), foldCase(other), `${one} ${other}`);
    }
    // Near misses stay apart: dotless i is no i, and e with an accent is no e.
    for (const [one, other] of [['\u0131', 'i'], ['\u00e9', 'e'], ['\u0130', 'i']]) {
      assert.notEqual(foldCase(one), foldCase(other), `${one} ${other}`);
    }
  });

test('on a disk that ignores case, a name with ſ, ß, U+FB06 or a decomposed letter is the name',
  { skip: CASELESS ? false : 'the disk of the temporary folder reads case' }, () => {
    const dir = working();
    // A locked file that does not exist yet, so that no inode compare finds it.
    const gone = (name) => () => ({ what: 'acceptance-lock version 1',
      files: [path.join(dir, 'checks', name)] });
    const run = (input, name) => decide({ input: { ...input, cwd: dir }, env: RUN, root: dir,
      locked: gone(name) });
    const start = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
    for (const [name, written] of [['gone.check.ts', 'gone.check.t\u017f'],
      ['class.ts', 'cla\u00df.ts'], ['first.ts', 'fir\ufb06.ts'],
      ['caf\u00e9.ts', 'cafe\u0301.ts']]) {
      firstLine(run(claude('Write', { file_path: path.join(dir, 'checks', written), content: 'x' },
        'implementer'), name), start);
      firstLine(run(codex('Bash', { command: `echo x > checks/${written}` }, 'default'), name),
        start);
      firstLine(run(codex('Bash', { command: `cp a checks/${written.slice(0, 2)}*` }, 'default'),
        name), start);
    }
    // One ? or [é] matches one letter é or ß, as the shell reads the name, and a decomposed é
    // is the same letter, whether the locked file exists or not.
    for (const [name, pattern] of [['caf\u00e9.ts', 'caf?.ts'], ['caf\u00e9.ts', 'caf[\u00e9].ts'],
      ['\u00e9.ts', '?.ts'], ['stra\u00dfe.ts', 'stra?e.ts'], ['cafe\u0301.ts', 'caf?.ts']]) {
      for (const exists of [false, true]) {
        const file = path.join(dir, 'checks', name);
        if (exists) fs.writeFileSync(file, 'x');
        firstLine(run(codex('Bash', { command: `rm checks/${pattern}` }, 'default'), name), start);
        if (exists) fs.unlinkSync(file);
      }
    }
    // A name that differs in more than case stays open.
    assert.equal(run(claude('Write', { file_path: path.join(dir, 'checks', 'gone.check.tz'),
      content: 'x' }, 'implementer'), 'gone.check.ts'), null);
  });

test('the reasons say what the code does', () => {
  const reason = guard(claude('Agent', { prompt: 'p', run_in_background: true }));
  assert.equal(reason.split('\n')[1],
    'An agent in the background can still run after the main session ends, so the guard ' +
    'denies it.');
  const locked = guard(claude('Edit', { file_path: LOCKED }, 'implementer'));
  assert.ok(locked.endsWith("A change to a locked file fails Verify's lock --verify --version " +
    '<N>.'), locked);
});

test('a deny names the path of a locked file on its second line', () => {
  const deep = path.join(WORK, 'checks', 'a-folder-with-a-long-name', 'another-long-folder',
    'a-check-with-a-long-name-for-the-corrected-reply.check.ts');
  const reason = decide({ input: claude('Edit', { file_path: deep }, 'implementer'), env: RUN,
    root: WORK,
    locked: () => ({ what: 'acceptance-lock version 1', files: [deep] }) });
  assert.equal(firstLine(reason, 'Leave the locked file as it is').split('\n')[1]
    .startsWith(`The call writes ${path.relative(WORK, deep)}.`), true);
});

test('the guard reads a command of 1 MB in linear time', () => {
  const MB = 1 << 20;
  for (const command of [(scale) => `cat > src/min.js <<'EOF'\n${'a.b(c);d&&e||f(g)/h.i>j;k=(l|m);'
    .repeat(sized(MB / 33, scale))}\nEOF`, (scale) => '('.repeat(sized(MB, scale)),
  (scale) => `sh ${'--a '.repeat(sized(MB / 4, scale))}x`,
  (scale) => `sh -${'c'.repeat(sized(MB, scale))}`,
  (scale) => 'sh -c "'.repeat(sized(MB / 7, scale)),
  // A group of zsh in each word, as f(g) of a minified script that is no here-document.
  (scale) => `echo ${'f(g)/h '.repeat(sized(MB / 7, scale))}`]) {
    linearTime(command(1).slice(0, 20), (scale) => {
      const input = codex('Bash', { command: command(scale) }, 'default');
      return () => guard(input);
    });
  }
});

// shellPatch returns the input of a Codex shell call that runs apply_patch with the patch of
// file, as Codex runs a patch that the model writes as a shell command.
const shellPatch = (file) => ({ command: `apply_patch <<'EOF'\n${patch(file).command}EOF\n` });

test('a Codex patch through the shell is read as a write of its files', () => {
  const start = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  firstLine(guard(codex('Bash', shellPatch(CHECK_PATH), 'default')), start);
  firstLine(guard(codex('Bash', shellPatch('.qory/build/x.json'), 'default')),
    'Leave .qory/build/ as it is');
  firstLine(guard(codex('Bash', shellPatch('src/reply.ts'))), 'Start an agent to change');
  assert.equal(guard(codex('Bash', shellPatch('src/reply.ts'), 'default')), null);
  assert.equal(guard(codex('Bash', shellPatch('.qory/artifacts/points.json'))), null);
});

test('patchPaths reads each file of a Codex patch', () => {
  assert.deepEqual(patchPaths('*** Begin Patch\n*** Update File: a.ts\n*** Move to: b.ts\n' +
    '@@\n-x\n+y\n*** Delete File: c.ts\n*** Add File: d/e.ts\n+z\n*** End Patch\n'),
  ['a.ts', 'b.ts', 'c.ts', 'd/e.ts']);
  // Codex trims white space from both ends of a line before it reads a header: U+0085 too.
  assert.deepEqual(patchPaths(' *** Delete File: a.ts\n\t*** Move to: b.ts \r\n' +
    '\u00a0*** Add File: c.ts\u3000\n\u0085*** Update File: d.ts\n*** Add File:e.ts\n'),
  ['a.ts', 'b.ts', 'c.ts', 'd.ts']);
  const start = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  for (const header of [' *** Delete File: ', '\t*** Update File: ', '  *** Move to: ']) {
    const text = `*** Begin Patch\n*** Update File: src/a.ts\n${header}${CHECK_PATH}\n` +
      '*** End Patch\n';
    firstLine(guard(codex('apply_patch', { command: text }, 'default')), start);
    firstLine(guard(codex('Bash', { command: `apply_patch <<'EOF'\n${text}EOF\n` }, 'default')),
      start);
  }
});

// The regular expression that patchPaths used before it scanned each line once. It is kept
// only for the comparison: on a header line that has a run of white space and then a
// character that is no white space, it takes time in the square of the run.
const OLD_SPACE = '\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f' +
  '\\u205f\\u3000';
const OLD_PATCH_FILE = new RegExp(`^[${OLD_SPACE}]*\\*\\*\\* (?:Add File|Update File|` +
  `Delete File|Move to): ([^]*?)[${OLD_SPACE}]*$`);
const oldPatchPaths = (text) => text.split('\n').map((line) => OLD_PATCH_FILE.exec(line))
  .filter((match) => match && match[1] !== '').map((match) => match[1]);

test('patchPaths reads the same paths as the regular expression that it replaced', () => {
  // A fixed seed, so that a failure runs again with the same lines.
  let seed = 0x2f6e2b1;
  const random = (limit) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return (((mixed ^ (mixed >>> 14)) >>> 0) % limit);
  };
  const pick = (list) => list[random(list.length)];
  // Each character of the white space that Codex trims, and the characters near it that are
  // none: Rust's trim reads U+FEFF and U+200B as text, and U+180E, which left White_Space in
  // Unicode 6.3.
  const spaces = ['\t', '\n', '\v', '\f', '\r', ' ', '\u0085', '\u00a0', '\u1680', '\u2000',
    '\u2005', '\u200a', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000'];
  const near = ['\ufeff', '\u200b', '\u180e', '\u0084', '\u00a1', '\u2010', '\u3001', '\u0000'];
  const words = ['Add File', 'Update File', 'Delete File', 'Move to', 'add file', 'ADD FILE',
    'Add  File', 'AddFile', 'Move To', 'Rename', 'Add File:', ''];
  const pieces = ['', 'a.ts', 'd/e.ts', 'x y', 'a\u3000b', ': c', '*** x', '\\', '.', '\u00e9',
    '*'];
  const run = () => Array.from({ length: random(4) }, () => (random(8) === 0 ? pick(near)
    : pick(spaces))).join('');
  const lines = [];
  for (let at = 0; at < 6000; at += 1) {
    const stars = random(10) === 0 ? '*'.repeat(random(6)) : '***';
    const gap = random(12) === 0 ? run() : ' ';
    const colon = random(12) === 0 ? pick([':', '::', ' :', ';', '']) : ':';
    const after = random(10) === 0 ? run() : ' ';
    lines.push(run() + stars + gap + pick(words) + colon + after + pick(pieces) +
      (random(3) === 0 ? run() : '') + (random(5) === 0 ? pick(pieces) + run() : ''));
  }
  // The lines that the tests above use, and the edges: nothing after the header, only white
  // space after it, one space or none after the colon, and white space inside a path.
  lines.push('*** Add File: a.ts', '*** Add File:', '*** Add File: ', '*** Add File:  ',
    '*** Add File:   a b  ', '*** Add File:\ta', '*** Add File:a', '  *** Move to: b ',
    '\u0085*** Update File: d.ts\u0085', '\ufeff*** Add File: a', '*** Add File: a\ufeff',
    '*** Begin Patch', '*** End Patch', '', ' ', '***', '*** ', '*** Add File: *** Add File: a');
  assert.ok(lines.length > 6000);
  let named = 0;
  for (const line of lines) {
    const old = oldPatchPaths(line);
    named += old.length;
    assert.deepEqual(patchPaths(line), old, JSON.stringify(line));
  }
  // A text of many lines is the paths of its lines in order.
  assert.deepEqual(patchPaths(lines.join('\n')), oldPatchPaths(lines.join('\n')));
  // The generator reaches paths with and without white space around them.
  assert.ok(named > 500, `${named} lines have a path`);
});

test('a patch line with 250,000 spaces is read in under 1 second by each reader', () => {
  const spaces = ' '.repeat(250000);
  const timed = (name, run) => {
    const start = process.hrtime.bigint();
    const result = run();
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    assert.ok(ms < 1000, `${name}: ${ms} ms`);
    return result;
  };
  // The spaces lie inside the path, as in `/a<spaces>x`, or at one end or both ends of the line.
  for (const [line, paths] of [[`*** Add File: /a${spaces}x`, [`/a${spaces}x`]],
    [`${spaces}*** Add File: /a${spaces}x${spaces}`, [`/a${spaces}x`]],
    [`*** Update File: /a${spaces}`, ['/a']], [`*** Move to: ${spaces}x`, [`${spaces}x`]],
    [`*** Delete File: ${spaces}`, []], [`${spaces}x`, []], [`*** Add File:${spaces}`, []]]) {
    assert.deepEqual(timed('patchPaths', () => patchPaths(`*** Begin Patch\n${line}\n`)), paths);
  }
  assert.deepEqual(patchPaths(`*** Add File: /a${spaces}x\n*** Add File: b${spaces}\n`),
    [`/a${spaces}x`, `b`]);
  assert.deepEqual(patchPaths(`${spaces}*** Add File: ${spaces}\n*** Move to: c`), ['c']);
  // The shell call of the report: a here-document with a patch that has such a line, on
  // Codex and on Claude Code, from the main session and from an agent.
  const command = `cat > /dev/null <<'X'\n*** Begin Patch\n*** Add File: /a${spaces}x\nX`;
  const short = `cat > /dev/null <<'X'\n*** Begin Patch\n*** Add File: /a x\nX`;
  for (const agent of [undefined, 'implementer']) {
    for (const make of [codex, claude]) {
      const reason = timed('decide', () => guard(make('Bash', { command }, agent)));
      // The deny text has the path, so only its first line is the same as for the short path.
      const first = (text) => (text === null ? null : text.split('\n')[0]);
      assert.equal(first(reason), first(guard(make('Bash', { command: short }, agent))));
    }
  }
  const text = `*** Begin Patch\n*** Add File: /a${spaces}x\n`;
  timed('apply_patch', () => guard(codex('apply_patch', { command: text })));
});

test('a path of 250,000 characters of .reports/ returns a decision in under 1 second', () => {
  const first = (text) => (text === null ? null : text.split('\n')[0]);
  const timed = (name, run) => {
    const start = process.hrtime.bigint();
    const result = run();
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    assert.ok(ms < 1000, `${name}: ${ms} ms`);
    return first(result);
  };
  const seen = new Set();
  for (const unit of ['.reports/', '.reports/a/', '.reports/.reports/x', '/', '=', ':']) {
    const big = unit.repeat(Math.ceil(250000 / unit.length)).slice(0, 250000);
    const small = unit.repeat(3);
    // A path that ends in .json is denied, and a path that ends in x is not, under .reports/.
    for (const end of ['x', 'a.json']) {
      for (const agent of [undefined, 'implementer']) {
        const calls = (text) => [
          ['Codex shell', codex('Bash', { command: `cat > /dev/null <<'X'\n*** Begin Patch\n` +
            `*** Add File: /a${text}\nX` }, agent)],
          ['Codex apply_patch', codex('apply_patch', { command: `*** Begin Patch\n` +
            `*** Add File: /a${text}\n` }, agent)],
          ['Claude Write', claude('Write', { file_path: `/a${text}`, content: 'x' }, agent)],
          ['Claude Edit', claude('Edit', { file_path: `/a${text}`, old_string: 'a',
            new_string: 'b' }, agent)]];
        const long = calls(big + end);
        const short = calls(small + end);
        for (let at = 0; at < long.length; at += 1) {
          const expected = first(guard(short[at][1]));
          seen.add(expected);
          assert.equal(timed(`${long[at][0]} ${unit}...${end}`, () => guard(long[at][1])),
            expected, `${long[at][0]} ${unit}...${end}`);
        }
      }
    }
  }
  // Both answers occur: a deny of a write to .reports/ and a pass.
  assert.ok(seen.has(null) && [...seen].some((one) => one && one.startsWith('Write no file')),
    [...seen].join(' | '));
});

// decoyShell returns a Codex shell call: a here-document whose patch has a header line with a
// path of 250,000 characters, then the apply_patch call of a patch that adds file.
const decoyShell = (path250k, file) => `cat > /dev/null <<'X'\n*** Begin Patch\n` +
  `*** Add File: ${path250k}\nX\napply_patch <<'EOF'\n*** Begin Patch\n*** Add File: ${file}\n` +
  '+{}\n*** End Patch\nEOF\n';

test('a decoy path of 250,000 characters does not hide a real write, in under 1 second', () => {
  const folder = '.reports/'.repeat(Math.ceil(250000 / 9)).slice(0, 250000);
  const decoys = [[`/a${folder}x`, '.reports/end.json', 'Write no file under .reports/'],
    [`/a${' '.repeat(250000)}x`, '.qory/build/x.json', 'Leave .qory/build/ as it is']];
  for (const [decoy, file, start] of decoys) {
    for (const make of [codex, claude]) {
      const begun = process.hrtime.bigint();
      const reason = guard(make('Bash', { command: decoyShell(decoy, file) }, 'implementer'));
      const ms = Number(process.hrtime.bigint() - begun) / 1e6;
      assert.ok(ms < 1000, `${file}: ${ms} ms`);
      firstLine(reason, start);
    }
  }
});

test('each hook entry decides a call of 250,000 characters in under 5 seconds', () => {
  const home = harnessHome();
  const env = { ...fakeQory(server()), QORY_HARNESS_HOME: home, CLAUDE_PROJECT_DIR: WORK };
  const load = os.loadavg()[0].toFixed(1);
  // run starts the hook script as a process, with the JSON of the input on stdin as the
  // runtime sends it, and returns the JSON that it prints, or null when it prints nothing.
  const run = (script, input) => {
    const begun = process.hrtime.bigint();
    const ran = spawnHook(path.join(home, 'hooks', script),
      { input: JSON.stringify(input), env, cwd: WORK, encoding: 'utf8', maxBuffer: 1 << 26,
        timeout: 20000, killSignal: 'SIGKILL' });
    const ms = Number(process.hrtime.bigint() - begun) / 1e6;
    assert.equal(ran.error, undefined, `${script} hung or failed after ${ms} ms at load ` +
      `average ${load}: ${ran.error}`);
    assert.ok(ms < 5000, `${script}: ${ms} ms at load average ${load}`);
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout === '' ? null : JSON.parse(ran.stdout);
  };
  const folder = '.reports/'.repeat(Math.ceil(250000 / 9)).slice(0, 250000);
  const spaces = ' '.repeat(250000);
  for (const [decoy, file, start] of [[`/a${spaces}x`, '.qory/build/x.json',
    'Leave .qory/build/ as it is'], [`/a${folder}x`, '.reports/end.json',
    'Write no file under .reports/']]) {
    const command = decoyShell(decoy, file);
    for (const [script, make] of [['tool-guard-codex.cjs', codex],
      ['tool-guard-claude.cjs', claude]]) {
      const out = run(script, make('Bash', { command }, 'implementer')).hookSpecificOutput;
      assert.equal(out.permissionDecision, 'deny', `${script} ${file}`);
      firstLine(out.permissionDecisionReason, start);
    }
  }
  // The Gemini entry of reports-guard: a write to a .json path under 250,000 characters of
  // .reports/ is denied, a shell command that ends in spaces and 2>&1 is not.
  const denied = run('reports-guard-gemini.cjs', { tool_name: 'write_file', cwd: WORK,
    tool_input: { file_path: `${folder}a.json`, content: 'x' } });
  assert.equal(denied.decision, 'deny');
  assert.ok(denied.reason.startsWith('Write no file under .reports/'), denied.reason);
  assert.deepEqual(run('reports-guard-gemini.cjs', { tool_name: 'run_shell_command', cwd: WORK,
    tool_input: { command: `ls${spaces}x` } }), {});
  assert.deepEqual(run('reports-guard-gemini.cjs', { tool_name: 'run_shell_command', cwd: WORK,
    tool_input: { command: `ls${spaces} 2>&1` } }), {});
  const shell = run('reports-guard-gemini.cjs', { tool_name: 'run_shell_command', cwd: WORK,
    tool_input: { command: `rm .reports/end.json${spaces} 2>&1` } });
  assert.equal(shell.decision, 'deny');
});

// harnessHome makes a folder with the layout of a composed harness, hooks/ and
// modules/<name>/, and returns it.
function harnessHome() {
  const home = next('home');
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  // The hooks are a copy whose artifact folder of a run is RUN_FOLDER.
  fs.cpSync(HOOKS, path.join(home, 'hooks'), { recursive: true });
  const gate = path.join(home, 'hooks', 'end-gate.cjs');
  const text = fs.readFileSync(gate, 'utf8');
  const line = "const RUN_FOLDER = '/tmp/qory-artifacts';";
  assert.ok(text.includes(line), 'end-gate.cjs sets the artifact folder of a run');
  fs.writeFileSync(gate, text.replace(line, `const RUN_FOLDER = ${JSON.stringify(RUN_FOLDER)};`));
  for (const module of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, module), path.join(home, 'modules', module));
  }
  // The inputs.json of a run, whose qory.run_id the checks read: the hooks run in a run.
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run-1' } }));
  return home;
}

let sessions = 0;

// hookArgs writes env as the session's environment of the harness home of script, a hook at
// <home>/hooks/, as Forager and qory write it in a run: to a new file, whose path goes to
// qory.session_env of <home>/inputs.json. The hook reads its environment from that file alone.
// inputs.json is replaced through a rename, so a hook that starts at the same time reads a whole
// file. It returns the arguments of node for the hook: on Claude Code, also the project folder, which
// the command gives as an argument.
function hookArgs(script, env = process.env) {
  const home = path.dirname(path.dirname(script));
  const inputs = path.join(home, 'inputs.json');
  const data = fs.existsSync(inputs) ? JSON.parse(fs.readFileSync(inputs, 'utf8')) : {};
  const file = path.join(tmp, `session-env-${sessions += 1}.json`);
  fs.writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(env)
    .filter(([, value]) => typeof value === 'string'))));
  fs.writeFileSync(`${file}.inputs`, JSON.stringify({ ...data,
    qory: { ...data.qory, session_env: file } }));
  fs.renameSync(`${file}.inputs`, inputs);
  return script.endsWith('-claude.cjs') ? [script, env.CLAUDE_PROJECT_DIR || ''] : [script];
}

// spawnHook runs the hook script with the options of spawnSync, in the session of hookArgs.
const spawnHook = (script, options) => childProcess.spawnSync(process.execPath,
  hookArgs(script, options.env), options);

// patchedHome returns a harness home whose reports-guard.cjs has `from` replaced by `to`: no
// adapter and no environment variable sets the options of decide, so a copy that the check
// patches is the way through the real wrappers to a guard with another limit. More pairs of
// from and to, in the arguments after the first two, patch the copy in more places.
function patchedHome(from, to, ...more) {
  const home = harnessHome();
  const file = path.join(home, 'hooks', 'reports-guard.cjs');
  let text = fs.readFileSync(file, 'utf8');
  const pairs = [from, to, ...more];
  for (let at = 0; at < pairs.length; at += 2) {
    assert.ok(text.includes(pairs[at]), `reports-guard.cjs has ${pairs[at]}`);
    text = text.replace(pairs[at], pairs[at + 1]);
  }
  fs.writeFileSync(file, text);
  return home;
}

// server returns a folder that stands for Qory Apiary's artifacts: the testdata and version 1
// of acceptance-lock, which locks CHECK_PATH.
function server(more = {}) {
  const root = next('server');
  fs.cpSync(TESTDATA, root, { recursive: true });
  const lock = { criteria: { version: 1 }, start_commit: '5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e',
    commit: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
    checks: [{ criterion: 'ac-4', path: CHECK_PATH, command: `npm test -- ${CHECK_PATH}`,
      failed_with: 1, sha256: sha(CHECK_TEXT) }] };
  const text = JSON.stringify({ ...wholeLock(lock), ...more }, null, 2);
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

// chosenVersions returns the number that a pull of each type with no version returns from the
// store in from: the approved version of main, else the newest.
function chosenVersions(from) {
  const chosen = {};
  for (const one of JSON.parse(fs.readFileSync(path.join(from, 'index.json'), 'utf8')).artifacts) {
    if ((one.name || 'main') !== 'main') continue;
    const approved = one.versions.find((each) => each.id === one.approved_version);
    chosen[one.type] = approved ? approved.number : one.newest_version;
  }
  return chosen;
}

// fakeQory returns an environment of a run whose qory pulls from into a new store. A pull of
// a type in failing exits with status. With typed, all pulls write into one store, the folder
// `into` when it is set, as qory does: index.json, and the folder of the pulled version of the
// type, which is the approved version, then the newest, with none named, and nothing else. A
// pull of a version that the store lacks exits 1, as qory does. With swap, { at, index }, the
// pull number `at` ends with the index.json file `index` in the store. With log, each pull
// appends its arguments to that file. fakeTime sets the clock of a pull and its timeout.
function fakeQory(from, status = 0, { failing = [], typed = false,
  into = null, swap = null, log = null } = {}) {
  const bin = next('bin');
  const store = into || next('store');
  fs.mkdirSync(bin);
  // A pull with no version returns the approved version of the type, else the newest.
  const chosen = typed ? chosenVersions(from) : {};
  const picks = Object.entries(chosen).map(([type, number]) =>
    `    '${type}') ver=${number} ;;\n`).join('');
  const copy = typed ? `mkdir -p '${store}'
cp '${from}/index.json' '${store}/index.json'
if [ "$4" = '--version' ]; then
  ver="$5"
  [ -d '${from}'/"$3"/main/v"$ver" ] || exit 1
else
  ver=''
  case "$3" in
${picks}  esac
fi
if [ -n "$ver" ]; then
  [ -d '${from}'/"$3"/main/v"$ver" ] || exit 1
  mkdir -p '${store}'/"$3"/main
  cp -R '${from}'/"$3"/main/v"$ver" '${store}'/"$3"/main/
fi
` : `mkdir -p '${store}'
cp -R '${from}/.' '${store}/'
`;
  const failed = failing.map((type) => `[ "$3" != '${type}' ] || exit 3\n`).join('');
  const count = swap ? `n=$(cat '${bin}/count' 2>/dev/null || echo 0); n=$((n + 1))
echo $n > '${bin}/count'
` : '';
  const later = swap ? `[ $n -ne ${swap.at} ] || cp '${swap.index}' '${store}/index.json'\n` : '';
  const logged = log ? `echo "$*" >> '${log}'\n` : '';
  fs.writeFileSync(path.join(bin, 'qory'), `#!/bin/sh
[ "$1 $2" = 'artifact pull' ] || exit 9
[ ${status} -eq 0 ] || exit ${status}
${logged}${count}${failed}${copy}${later}echo '${store}'
`, { mode: 0o755 });
  return { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    QORY_RUN_ID: 'run-1', QORY_RUN_REPOSITORIES: 'example-org/shop' };
}

test('lockedFiles reads the files of the lock with the reader of checks.cjs', () => {
  // The run of each harness home of the tests is the same, so the cache of an earlier test
  // in WORK goes first.
  lockCache.invalidate(fs.realpathSync(WORK));
  const home = harnessHome();
  const script = path.join(home, 'hooks', 'tool-guard-claude.cjs');
  const env = fakeQory(server());
  // It passes the data of the lock on, whose commit the lift reads.
  const { data, ...read } = lockedFiles({ root: WORK, env, script, spawn: viaSh });
  assert.match(data.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(read, { what: 'acceptance-lock version 1', files: [LOCKED], number: 1,
    checks: [{ file: LOCKED, criterion: 'ac-4', hash: undefined, version: 1 }] });
  // No version of the lock: nothing is locked. The run keeps the lock it read in its cache,
  // so a read of the same run takes it from there until the cache goes.
  const empty = next('server');
  fs.cpSync(TESTDATA, empty, { recursive: true });
  assert.equal(lockedFiles({ root: WORK, env: fakeQory(empty), script, spawn: viaSh }).number, 1);
  lockCache.invalidate(fs.realpathSync(WORK));
  assert.deepEqual(lockedFiles({ root: WORK, env: fakeQory(empty), script, spawn: viaSh }),
    { files: [] });
  // A pull that fails is a problem of the lock's type, which denies a write.
  lockCache.invalidate(fs.realpathSync(WORK));
  const failed = lockedFiles({ root: WORK, env: fakeQory(empty, 3), script,
    spawn: viaSh });
  assert.equal(failed.type, 'acceptance-lock');
  assert.equal(failed.problem,
    'Run `qory artifact pull acceptance-lock`, then write again.\nThe pull exited with 3.');
});

// In a run with access read, the checkout is mounted read-only, so the cache of the lock is
// never written, and the guard pulled the lock before each command, 1.4 s each time.
test('the guard pulls no lock for a checkout on a read-only mount, and only there', (t) => {
  const root = fs.realpathSync(working());
  const file = path.join(root, CHECK_PATH);
  const script = path.join(harnessHome(), 'hooks', 'tool-guard-claude.cjs');
  const env = fakeQory(server());
  const calls = [
    { tool_name: 'Write', tool_input: { file_path: file, content: 'x' } },
    { tool_name: 'Bash', tool_input: { command: `cp /tmp/a ${CHECK_PATH}` } }];
  let pulls = 0;
  const spawn = (...args) => {
    pulls += 1;
    return viaSh(...args);
  };
  const answers = () => calls.map((call) => decide({ root, env, script, spawn,
    input: { cwd: root, agent_id: 'a1', agent_type: 'harness:software-developer', ...call } }));
  const access = fs.accessSync;
  let code = 'EROFS';
  t.mock.method(fs, 'accessSync', (target, ...more) => {
    if (target !== root) return access(target, ...more);
    throw Object.assign(new Error(code), { code });
  });
  assert.deepEqual(answers(), [null, null]);
  assert.equal(pulls, 0);
  // A folder with no write bit is no such mount: an agent can take the bit away and set it
  // again, so the lock still counts.
  code = 'EACCES';
  for (const reason of answers()) assert.match(reason, /acceptance-lock version 1/);
  assert.ok(pulls > 0);
});

test('the guard denies a write to a locked check in the folder of a change request', () => {
  // Catches: a check of another folder that the guard reads as a file of a further
  // repository, so that a write to the check in its folder goes through.
  const name = 'example-org-web-12-1a2b3c4d';
  const folder = `.qory/change-requests/${name}`;
  const dir = working();
  fs.mkdirSync(path.join(dir, folder, 'checks'), { recursive: true });
  fs.writeFileSync(path.join(dir, folder, CHECK_PATH), CHECK_TEXT);
  const command = `npm test -- ${CHECK_PATH}`;
  const step = (id, more) => ({ id, ...more, command, result_file: 'out/junit.xml', minutes: 5,
    read_only: [{ path: CHECK_PATH }, { repository: name, path: CHECK_PATH }] });
  const store = server({
    checks: [{ criterion: 'ac-4', path: CHECK_PATH, command, format: 'junit', failed_with: 1,
      sha256: sha(CHECK_TEXT) }, { criterion: 'ac-4', repository: name, path: CHECK_PATH,
      command, format: 'junit', failed_with: 1, sha256: sha(CHECK_TEXT) }],
    step_manifest: { steps: [step('ac-4-1', {}), step('ac-4-2', { repository: name })],
      put_back: { base: [{ commit: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678' },
        { repository: name, commit: '5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e' }],
      folders: [{ path: 'checks' }, { repository: name, path: 'checks' }], keep: [],
      steps: ['ac-4-1', 'ac-4-2'] } },
  });
  const guarded = (requests) => {
    const home = harnessHome();
    fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: { run_id: 'run-1',
      change_requests: requests } }));
    const env = { ...fakeQory(store), QORY_HARNESS_HOME: home, CLAUDE_PROJECT_DIR: dir };
    lockCache.invalidate(fs.realpathSync(dir));
    const ran = spawnHook(
      path.join(home, 'hooks', 'tool-guard-claude.cjs'), { input: JSON.stringify(claude('Write',
        { file_path: path.join(dir, folder, CHECK_PATH), content: 'x' }, 'implementer')), env,
      cwd: dir, encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout === '' ? null : JSON.parse(ran.stdout).hookSpecificOutput;
  };
  const denied = guarded([{ collection: 'web', ref: 'main', why: 'source', name, folder }]);
  assert.equal(denied.permissionDecision, 'deny');
  firstLine(denied.permissionDecisionReason,
    'Leave the locked file as it is: acceptance-lock version 1 locks it.');
  // A run that lists no such folder reads the name as the path of a further repository.
  assert.equal(guarded([]), null);
});

test('each entry file prints the deny of its runtime', () => {
  const home = harnessHome();
  const env = { ...fakeQory(server()), QORY_HARNESS_HOME: home };
  delete env.CLAUDE_PROJECT_DIR;
  const run = (runtime, input) => {
    // Claude Code gives the working folder in CLAUDE_PROJECT_DIR, and Codex runs the hook in
    // it.
    const ran = spawnHook(
      path.join(home, 'hooks', `tool-guard-${runtime}.cjs`),
      { input: JSON.stringify(input), env: { ...env, CLAUDE_PROJECT_DIR: WORK }, cwd: WORK,
        encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout === '' ? null : JSON.parse(ran.stdout).hookSpecificOutput;
  };
  const denied = (out, start, check = firstLine) => {
    assert.equal(out.hookEventName, 'PreToolUse');
    assert.equal(out.permissionDecision, 'deny');
    check(out.permissionDecisionReason, start);
  };
  const lockStart = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  denied(run('claude', claude('Write', { file_path: path.join(WORK, 'a.ts') })),
    'Start an agent to change');
  denied(run('claude', claude('Edit', { file_path: LOCKED }, 'implementer')), lockStart);
  denied(run('claude', claude('Agent', { prompt: 'p', run_in_background: true })),
    'Start the agent with run_in_background false');
  assert.equal(run('claude', claude('Write', { file_path: path.join(WORK, 'a.ts') }, 'w')), null);
  denied(run('codex', codex('apply_patch', patch('a.ts'))), 'Start an agent to change');
  denied(run('codex', codex('Bash', { command: `echo from-shell > ${CHECK_PATH}` })), lockStart);
  assert.equal(run('codex', codex('spawn_agent', { message: 'say done' })), null);
  assert.equal(run('codex', codex('Bash', { command: 'echo from-shell > free/echo.txt' })), null);
  // On Codex, reports-guard denies a direct write to .reports/ first.
  denied(run('codex', codex('apply_patch', patch('/tmp/qory-artifacts/.reports/starts.json'),
    'default')), 'Write no file under .reports/');
  denied(run('codex', codex('Bash', { command: 'rm /tmp/qory-artifacts/.reports/end.json' })),
    SHELL_START);
  // On Claude Code, decide runs reports-guard too, for each tool.
  for (const command of ['echo {} > .qory/artifacts/.reports/results.json',
    'rm -rf .qory/artifacts/.reports']) {
    denied(run('claude', claude('Bash', { command }, 'implementer')),
      SHELL_START);
  }
  denied(run('claude', claude('Write', { file_path: `${RUN_FOLDER}/.reports/results.json`,
    content: '{}' }, 'implementer')), 'Write no file under .reports/');
  denied(run('claude', claude('Edit', { file_path: `${RUN_FOLDER}/.reports/starts.json.lock` },
    'implementer')), 'Write no file under .reports/');
  // checks.cjs of the harness passes, also with other commands around it, as in run 44, where
  // a read of .reports/ after it was denied; python3 -c with a path under .reports/ is denied.
  const checks = path.join(home, 'modules', 'core', 'skills', 'running-a-workflow', 'checks.cjs');
  const python = `rm -rf ${RUN_FOLDER}/.film/pages/; python3 -c "import json;d=json.load(` +
    `open('${RUN_FOLDER}/.reports/build-ledger.json'));print(d['steps'][-1])" 2>&1 | head -5`;
  for (const runtime of ['claude', 'codex']) {
    const make = runtime === 'claude' ? claude : codex;
    for (const command of [`node ${checks} end ${RUN_FOLDER}/.reports/results.json`,
      `${checks} feedback points; echo "exit $?"; ls ${RUN_FOLDER} ${RUN_FOLDER}/.reports 2>&1 ` +
        '| head',
      `${checks} report a ${RUN_FOLDER}/.reports/a-1.md && ls ${RUN_FOLDER}/.reports`]) {
      assert.equal(run(runtime, make('Bash', { command }, 'implementer')), null, command);
    }
    assert.equal(run(runtime, make('Bash', { command: python }, 'implementer'))
      .permissionDecisionReason, reportsGuard.shellOpaqueReason('python3'), runtime);
  }
});

// hookRun returns a folder that stands for the working folder of a run, a harness home, and
// hook(runtime, input), which runs the entry file of runtime on input and returns its deny
// reason, or null. Claude Code ends a step with PostToolBatch, whose tool_calls list every
// call of the step; Codex starts a step with PreModelRequest.
function hookRun(root = next('hooks')) {
  fs.mkdirSync(root, { recursive: true });
  const home = harnessHome();
  // A write below the working folder pulls the lock: the fake qory has one that locks no file
  // of the folder.
  const env = { ...fakeQory(server()), QORY_HARNESS_HOME: home, CLAUDE_PROJECT_DIR: root };
  const hook = (runtime, input) => {
    const ran = spawnHook(
      path.join(home, 'hooks', `tool-guard-${runtime}.cjs`),
      { input: JSON.stringify({ cwd: root, ...input }), env, cwd: root, encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stderr);
    assert.equal(ran.stderr, '');
    return ran.stdout === '' ? null : JSON.parse(ran.stdout).hookSpecificOutput
      .permissionDecisionReason;
  };
  return { root, home, env, hook };
}

// claudeAgent and codexAgent return the hook inputs of an agent of type type, or of the main
// session when type is null.
const claudeAgent = (type) => (type ? { session_id: 's-1', agent_id: 'a380cc41002eba5f8',
  agent_type: type } : { session_id: 's-1' });
const codexAgent = (type) => (type ? { session_id: '01a1df95-ebfe', turn_id: 'turn-1',
  agent_id: '01a1df95-0000', agent_type: type, model: 'gpt-5.5' }
  : { session_id: '01a1df95-ebfe', turn_id: 'turn-1', model: 'gpt-5.5' });

// codexStep runs one Codex step of the agent of who: the model request, then the calls.
function codexStep(hook, who, calls) {
  assert.equal(hook('codex', { ...who, hook_event_name: 'PreModelRequest' }), null);
  for (const call of calls) {
    const reason = hook('codex', { ...who, hook_event_name: 'PreToolUse',
      permission_mode: 'bypassPermissions', ...call });
    if (reason) return reason;
  }
  return null;
}

test('the copy of destinations and the reads of their folders pass, unchanged', () => {
  // The session copies the destinations that the code explorer names, and agents read them.
  const folder = '/tmp/qory-destinations/host.example.com/example-org/web';
  for (const command of ['/qory/qory destination clone tg_8k2m4n6p8q0r2s4t',
    'qory destination clone tg_8k2m4n6p8q0r2s4t tg_9n3p5q7r9s1t3v5w']) {
    assert.equal(guard(claude('Bash', { command })), null, command);
    assert.equal(guard(codex('Bash', { command })), null, command);
  }
  for (const command of [`ls -A ${folder}`, `grep -r --exclude-dir=.git -- 'hours' ${folder}`,
    `find ${folder} -name .git -prune -o -type l -print`,
    `find ${folder} -maxdepth 1 -name .git -prune -o -type l -print`,
    'find . -maxdepth 1 -name .git -prune -o -type l -print']) {
    assert.equal(guard(claude('Bash', { command }, 'code-explorer')), null, command);
    assert.equal(guard(codex('Bash', { command }, 'code-explorer')), null, command);
  }
  assert.equal(guard(claude('Read', { file_path: `${folder}/src/cart.ts` }, 'code-explorer')),
    null);
  assert.equal(guard(claude('Grep', { pattern: 'hours', path: folder }, 'proposal-reviewer')),
    null);
  assert.equal(guard(claude('Glob', { pattern: '*', path: folder }, 'code-explorer')), null);
});

test('a harness home below the working folder cannot be written, and a link out of it is not read',
  () => {
    const { root, env } = hookRun();
    const home = path.join(root, '.qory', 'harness');
    fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
    fs.cpSync(path.join(MODULES, 'software-factory', 'agents'),
      path.join(home, 'modules', 'sf', 'agents'), { recursive: true });
    const agentFile = path.join(home, 'modules', 'sf', 'agents', 'spec-reviewer.md');
    const run = { ...env, QORY_HARNESS_HOME: home };
    const write = (command) => decide({ input: { ...codex('Bash', { command }, 'implementer'),
      cwd: root }, env: run, root, locked: () => ({ files: [] }) });
    const start = 'Leave the composed harness as it is: the tool guard and the agent files are ' +
      'there.';
    firstLine(write(`sed -i s/Read/Write/ ${agentFile}`), start);
    firstLine(write('echo x >> .qory/harness/modules/sf/agents/spec-reviewer.md'), start);
    firstLine(write('rm -rf .qory/harness'), start);
    firstLine(decide({ input: { ...claude('Edit', { file_path: agentFile }, 'implementer'),
      cwd: root }, env: run, root, locked: () => ({ files: [] }) }), start);
    assert.equal(write('echo x > src/a.ts'), null);
    // The home is denied, so the writes key of its agent file holds.
    assert.deepEqual(writesOf(home, 'walkthrough-writer', root),
      ['walkthrough.md', 'look-at.json']);
    // A module that links to a folder of the working folder outside the home is not read.
    const moved = path.join(root, 'moved-sf');
    fs.renameSync(path.join(home, 'modules', 'sf'), moved);
    fs.symlinkSync(moved, path.join(home, 'modules', 'sf'));
    assert.equal(writesOf(home, 'walkthrough-writer', root), null);
  });

// linkedHome makes the home of a linked compose at .qory/harness of root: qory links each
// module of the home to its source, here source, a folder that holds the agents of the
// software factory.
function linkedHome(root, source = next('sf-source')) {
  const home = path.join(root, '.qory', 'harness');
  fs.mkdirSync(path.join(home, 'modules'), { recursive: true });
  fs.cpSync(path.join(MODULES, 'software-factory', 'agents'), path.join(source, 'agents'),
    { recursive: true });
  fs.symlinkSync(source, path.join(home, 'modules', 'sf'));
  return { home, source };
}

test('a wildcard follows at most LINKED_MOST links that it matches', () => {
  const { linkedAll, LINKED_MOST } = require(path.join(HOOKS, 'tool-guard.cjs'));
  const dir = next('many-links');
  fs.mkdirSync(path.join(dir, 'target'), { recursive: true });
  for (let one = 0; one < 3; one += 1) {
    fs.symlinkSync(path.join(dir, 'target'), path.join(dir, `few-${one}`));
  }
  assert.equal(linkedAll(path.join(dir, 'few-*', 'x'), false, false).length, 4);
  for (let one = 0; one < LINKED_MOST + 36; one += 1) {
    fs.symlinkSync(path.join(dir, 'target'), path.join(dir, `many-${one}`));
  }
  assert.equal(linkedAll(path.join(dir, 'many-*', 'x'), false, false).length, LINKED_MOST);
});

test('a file tool that writes through a link of a home below the working folder is denied',
  () => {
    const { root, env } = hookRun();
    const { home, source } = linkedHome(root);
    const run = { ...env, ...RUN, QORY_HARNESS_HOME: home };
    const decideAs = (input) => decide({ input: { ...input, cwd: root }, env: run, root,
      locked: () => ({ files: [] }) });
    const start = 'Leave the composed harness as it is';
    const file = 'modules/sf/agents/spec-reviewer.md';
    // The path as written: absolute, relative, with .. and . parts and a doubled slash, and in
    // another case on a disk that ignores case. The link of the module moves its real path to
    // the source, outside the working folder.
    const forms = [`${home}/${file}`, `.qory/harness/${file}`,
      `${home}/../harness/${file}`, `${home}//modules/./sf/agents/spec-reviewer.md`];
    if (fs.existsSync(path.join(root, '.QORY', 'HARNESS'))) {
      forms.push(`${root}/.QORY/HARNESS/${file}`);
    }
    for (const form of forms) {
      for (const agent of ['implementer', undefined]) {
        for (const input of [claude('Write', { file_path: form, content: 'x' }, agent),
          claude('Edit', { file_path: form, old_string: 'a', new_string: 'b' }, agent),
          claude('MultiEdit', { file_path: form, edits: [] }, agent),
          claude('NotebookEdit', { notebook_path: form, new_source: 'x' }, agent),
          codex('apply_patch', patch(form), agent),
          codex('Bash', { command: `apply_patch <<'EOF'\n${patch(form).command}EOF` }, agent)]) {
          firstLine(decideAs(input), start);
        }
      }
    }
    // A shell command decides by the text, and so cannot replace the link or write through it.
    for (const command of ['ln -sfn /tmp/x .qory/harness/modules/sf',
      `ln -sfn /tmp/x ${home}/modules/sf`, 'mv /tmp/x .qory/harness/modules/sf',
      'rm .qory/harness/modules/sf && ln -s /tmp/x .qory/harness/modules/sf',
      'rm .qory/harness/modules/sf', `echo x > .qory/harness/${file}`,
      `cp /tmp/x .qory/harness/${file}`]) {
      for (const agent of ['implementer', undefined]) {
        firstLine(decideAs(codex('Bash', { command }, agent)), start);
      }
    }
    // A path that does not exist yet, and a path longer than PATH_MAX, reach no home.
    const homed = (file) => {
      const reason = decideAs(claude('Write', { file_path: file, content: 'x' }, 'implementer'));
      return reason !== null && reason.startsWith(start);
    };
    assert.equal(homed(path.join(root, 'fresh', 'sub', 'a.ts')), false);
    assert.equal(homed(path.join(root, 'src', `${'a/'.repeat(600)}b.ts`)), false);
    // The file tools take no path longer than PATH_MAX, so throughHome is read alone for one.
    const { throughHome } = require(path.join(HOOKS, 'tool-guard.cjs'));
    const long = path.join(home, 'modules', `${'a/'.repeat(2100)}b.md`);
    assert.equal(throughHome([long], home, (one) => one), undefined);
    assert.equal(throughHome([path.join(home, file)], home, (one) => one), path.join(home, file));
    // The file of the source, written by its real path outside the working folder, is not
    // kept: a session that runs with no wall can write what its user can. A walled run, or a
    // run that hides the harness, copies the modules into the home, where the guard keeps them.
    assert.equal(decideAs(claude('Write', { file_path: path.join(source, 'agents',
      'spec-reviewer.md'), content: 'x' }, 'implementer')), null);
  });

// cacheRun returns a run whose qory pulls from the folder from, a copy of the testdata with no
// lock, and logs each pull: hook(runtime, input) as hookRun has it, pulls() the number of pulls
// so far, the write of the check by an agent, and lock(), which adds version 1 of the lock of
// server to from, as a push of another session would.
function cacheRun() {
  const root = next('cache');
  fs.mkdirSync(path.join(root, path.dirname(CHECK_PATH)), { recursive: true });
  fs.writeFileSync(path.join(root, CHECK_PATH), CHECK_TEXT);
  const home = harnessHome();
  const from = next('cache-server');
  fs.cpSync(TESTDATA, from, { recursive: true });
  const log = path.join(next('cache-log'), 'pulls');
  fs.mkdirSync(path.dirname(log));
  const env = { ...fakeQory(from, 0, { log }), QORY_HARNESS_HOME: home, CLAUDE_PROJECT_DIR: root };
  const hook = (runtime, input) => {
    const ran = spawnHook(
      path.join(home, 'hooks', `tool-guard-${runtime}.cjs`),
      { input: JSON.stringify({ cwd: root, ...input }), env, cwd: root, encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout === '' ? null : JSON.parse(ran.stdout).hookSpecificOutput
      .permissionDecisionReason;
  };
  const pulls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n')
    .filter(Boolean).length : 0);
  const write = { tool_name: 'Write', tool_input: { file_path: path.join(root, CHECK_PATH),
    content: CHECK_TEXT }, tool_use_id: 't-write' };
  const lock = () => fs.cpSync(server(), from, { recursive: true });
  return { root, home, hook, pulls, write, lock, cache: lockCache.filesOf(fs.realpathSync(root)) };
}

// holdsOf returns the hold files of cache, the files of lockCache.filesOf, each as its JSON.
function holdsOf(cache) {
  const names = fs.existsSync(cache.holds) ? fs.readdirSync(cache.holds) : [];
  return names.map((name) => JSON.parse(fs.readFileSync(path.join(cache.holds, name), 'utf8')));
}

test('the guard reads the lock once per run, and again while a push may run', () => {
  const { root, home, hook, pulls, write, lock, cache } = cacheRun();
  const who = { session_id: 's-1', agent_id: 'w1', agent_type: 'implementer' };
  const pre = (input, call) => hook('claude', { ...input, hook_event_name: 'PreToolUse', ...call });
  assert.equal(pre(who, write), null);
  assert.equal(pulls(), 1);
  assert.equal(pre(who, write), null);
  assert.equal(pre({ session_id: 's-1' }, { tool_name: 'Bash', tool_input: { command: 'ls' } }),
    null);
  assert.equal(pulls(), 1);
  // The cache lies in .qory/build/, with the run as its key.
  assert.equal(cache.cache, path.join(fs.realpathSync(root), '.qory', 'build', 'lock-cache',
    'cache.json'));
  const kept = JSON.parse(fs.readFileSync(cache.cache, 'utf8'));
  assert.equal(kept.key, JSON.parse(fs.readFileSync(path.join(home, 'inputs.json'), 'utf8'))
    .qory.run_id);
  assert.deepEqual(kept.entries['lock/acceptance-lock'].value, { version: null });
  // Another session of the run reads the same cache.
  assert.equal(pre({ ...who, session_id: 's-2' }, write), null);
  assert.equal(pulls(), 1);
  // A lock that a push from outside the run makes counts after the cache's time.
  lock();
  assert.equal(pre(who, write), null);
  const old = JSON.parse(fs.readFileSync(cache.cache, 'utf8'));
  old.entries['lock/acceptance-lock'].at = 1;
  fs.writeFileSync(cache.cache, JSON.stringify(old));
  firstLine(pre({ ...who, session_id: 's-2' }, write), LOCKED_START);
  assert.equal(JSON.parse(fs.readFileSync(cache.cache, 'utf8')).entries['lock/acceptance-lock']
    .value.number, 1);
  // A push of the session holds the cache: the write in its step reads the lock again.
  const push = { tool_name: 'Bash', tool_input: { command: '/qory/qory artifact push ' +
    'acceptance-lock /tmp/qory-artifacts/acceptance-lock.json' }, tool_use_id: 't-push' };
  pre(who, push);
  assert.equal(fs.existsSync(cache.cache), false);
  assert.deepEqual(holdsOf(cache).map((one) => ({ ...one, at: 0 })),
    [{ session: 's-1', agent: 'w1', at: 0 }]);
  const before = pulls();
  firstLine(pre(who, write), LOCKED_START);
  firstLine(pre(who, write), LOCKED_START);
  assert.ok(pulls() >= before + 2);
  assert.equal(fs.existsSync(cache.cache), false);
  // Only the end of the step of the agent of the session that pushed releases the hold.
  hook('claude', { session_id: 's-1', hook_event_name: 'PostToolBatch', tool_calls: [] });
  hook('claude', { ...who, session_id: 's-2', hook_event_name: 'PostToolBatch', tool_calls: [] });
  assert.equal(holdsOf(cache).length, 1);
  hook('claude', { ...who, hook_event_name: 'PostToolBatch',
    tool_calls: [{ ...push, tool_response: 'ok' }, { ...write, tool_response: 'ok' }] });
  assert.equal(holdsOf(cache).length, 0);
  firstLine(pre(who, write), LOCKED_START);
  assert.equal(JSON.parse(fs.readFileSync(cache.cache, 'utf8')).entries['lock/acceptance-lock']
    .value.number, 1);
  // A hold whose step never ended counts for 5 minutes.
  fs.writeFileSync(path.join(cache.holds, 'old.json'),
    JSON.stringify({ session: 's-9', agent: 'x', at: 1 }));
  assert.equal(lockCache.held(cache, Date.now()), false);
  // The end of a session removes the cache, and keeps a hold that an agent that still runs
  // may hold, as on Codex.
  lockCache.hold(root, { session: 's-1', agent: 'w1' });
  clearCache(root, path.join(home, 'hooks', 'end-gate-claude.cjs'));
  assert.equal(fs.existsSync(cache.cache), false);
  assert.equal(lockCache.held(cache, Date.now()), true);
});

// A read of the lock that pulls before a push, and ends after it, writes no cache: the push
// sets gen anew, and the hold of a push counts while the read runs.
test('a read that spans a push or a hold writes no cache', () => {
  const root = next('span');
  fs.mkdirSync(root);
  const files = lockCache.filesOf(root);
  const opts = { root, key: 'run-1' };
  // A push of a verb during the read.
  assert.equal(lockCache.cached(opts, 'lock/x', () => {
    lockCache.invalidate(root);
    return 'old';
  }), 'old');
  assert.equal(fs.existsSync(files.cache), false);
  // A hold and its release during the read.
  assert.equal(lockCache.cached(opts, 'lock/x', () => {
    lockCache.hold(root, { session: 's-1', agent: 'a' });
    lockCache.release(root, { session: 's-1', agent: 'a' });
    return 'old';
  }), 'old');
  assert.equal(fs.existsSync(files.cache), false);
  // A hold that starts during the read and stays.
  assert.equal(lockCache.cached(opts, 'lock/x', () => {
    lockCache.hold(root, { session: 's-1', agent: 'a' });
    return 'old';
  }), 'old');
  assert.equal(fs.existsSync(files.cache), false);
  lockCache.release(root, { session: 's-1', agent: 'a' });
  // Each agent has its own hold: the release of one keeps the hold of the other.
  lockCache.hold(root, { session: 's-1', agent: 'a' });
  lockCache.hold(root, { session: 's-1', agent: 'b' });
  lockCache.release(root, { session: 's-1', agent: 'b' });
  assert.equal(lockCache.held(files, Date.now()), true);
  assert.equal(lockCache.cached(opts, 'lock/x', () => 'old'), 'old');
  assert.equal(fs.existsSync(files.cache), false);
  lockCache.release(root, { session: 's-1', agent: 'a' });
  assert.equal(lockCache.held(files, Date.now()), false);
  // With none, the read writes its entry, and the next read takes it; a read of another run
  // pulls; fresh pulls and writes what it read.
  assert.equal(lockCache.cached(opts, 'lock/x', () => 'new'), 'new');
  assert.equal(lockCache.cached(opts, 'lock/x', () => 'other'), 'new');
  assert.equal(lockCache.cached({ root, key: 'run-2' }, 'lock/x', () => 'other'), 'other');
  assert.equal(lockCache.cached({ root, key: 'run-2' }, 'lock/x', () => 'newer',
    { fresh: true }), 'newer');
  assert.equal(lockCache.cached({ root, key: 'run-2' }, 'lock/x', () => 'other'), 'newer');
});

test('a call that may push holds the cache of the lock, on Codex too', () => {
  const { home, hook, pulls, write, cache } = cacheRun();
  const folder = `F=${home}/modules/core/skills/running-a-workflow`;
  const who = codexAgent('implementer');
  const shell = (command) => ({ tool_name: 'Bash', tool_input: { command } });
  assert.equal(codexStep(hook, who, [write]), null);
  assert.equal(pulls(), 1);
  // Reads, a checks.cjs call other than lock, and a program that the guard can name push
  // nothing that sets no cache: a verb of checks.cjs that such a program runs sets the cache
  // itself.
  for (const command of ['ls', "grep -rn 'x' src", 'node scripts/release.js', 'npm test',
    'npx vitest run', 'bash scripts/build.sh', 'python3 tools/report.py',
    `${folder}; $F/checks.cjs notes a`, `${folder}; $F/versions.cjs`,
    `${folder}; $F/checks.cjs notes a; echo "exit=$?"`]) {
    hook('codex', { ...who, hook_event_name: 'PreToolUse', permission_mode: 'bypassPermissions',
      ...shell(command) });
    assert.equal(holdsOf(cache).length, 0, command);
  }
  // A push or a verdict that the command shows, or one that the guard cannot read, holds it.
  for (const command of ["Q=/qory/qory; $Q artifact pu''sh x y",
    '/qory/qory artifact push spec /tmp/qory-artifacts/spec.md', 'eval "$PUSH"',
    'bash -c "$PUSH"', 'qory artifact $WHAT spec spec.md',
    '$(command -v qory) artifact push x y', 'qory run verdict passed',
    `${folder}; $F/checks.cjs lock`, `${folder}; $F/other.cjs; echo "exit=$?"`]) {
    hook('codex', { ...who, hook_event_name: 'PreToolUse', permission_mode: 'bypassPermissions',
      ...shell(command) });
    assert.equal(holdsOf(cache).length, 1, command);
    // The next model request of the agent ends the step and releases the hold.
    assert.equal(hook('codex', { ...who, hook_event_name: 'PreModelRequest' }), null);
    assert.equal(holdsOf(cache).length, 0, command);
  }
});

test('in a linked compose, the writes key is read from the agent file of the source', () => {
  const { root } = hookRun();
  const { home } = linkedHome(root);
  // walkthrough-writer writes only the files of its writes key.
  assert.deepEqual(writesOf(home, 'walkthrough-writer', root),
    ['walkthrough.md', 'look-at.json']);
  const runFolder = next('linked-artifacts');
  fs.mkdirSync(runFolder);
  const write = (name) => decide({ input: { ...claude('Write', { file_path: path.join(
    runFolder, name), content: 'x' }, WALKER), cwd: root }, env: { ...RUN,
    QORY_HARNESS_HOME: home }, root, runFolder, runtime: 'claude',
  locked: () => ({ files: [] }) });
  assert.equal(write('walkthrough.md'), null);
  assert.equal(write('look-at.json'), null);
  for (const file of ['notes.md', 'verification.json']) {
    firstLine(write(file), 'Write only walkthrough.md, look-at.json in the artifact folder, ' +
      'with Write or apply_patch.');
  }
});

test('a module source in the working folder outside the home gives no writes key', () => {
  // The harness repository, or a fork of it, as the checkout: the source of each module lies
  // in the working folder outside the home, where a session can write as its user can. The
  // writes key is not read from such a file, and a deny there would add no boundary, so the
  // agent writes as an agent with no file.
  const { root } = hookRun();
  const { home } = linkedHome(root, path.join(root, 'modules', 'software-factory'));
  assert.equal(writesOf(home, 'walkthrough-writer', root), null);
  const runFolder = next('source-artifacts');
  fs.mkdirSync(runFolder);
  assert.equal(decide({ input: { ...claude('Write', { file_path: path.join(runFolder,
    'notes.md'), content: 'x' }, WALKER), cwd: root }, env: { ...RUN, QORY_HARNESS_HOME: home },
  root, runFolder, runtime: 'claude', locked: () => ({ files: [] }) }), null);
});

// guardCommands returns the PreToolUse commands of the guard in the settings of core, as qory
// writes them for the harness home home: claude, the program and args of Claude Code, and
// codex, the shell command of Codex.
function guardCommands(home) {
  const swap = (text) => text.replaceAll('$QORY_NODE', process.execPath)
    .replaceAll('$QORY_HARNESS_HOME', home);
  const settings = JSON.parse(fs.readFileSync(path.join(MODULES, 'core', 'settings', 'claude',
    'settings.json'), 'utf8'));
  const { command, args } = settings.hooks.PreToolUse[0].hooks[0];
  const toml = fs.readFileSync(path.join(MODULES, 'core', 'settings', 'codex', 'config.toml'),
    'utf8');
  const block = toml.slice(toml.indexOf('[[hooks.PreToolUse]]'));
  return { claude: { command, args: args.map(swap) },
    codex: swap(JSON.parse(/^command = (".*")$/m.exec(block)[1])) };
}

test('on Claude Code, each PreToolUse command hook blocks the call when it fails', () => {
  const settings = JSON.parse(fs.readFileSync(path.join(MODULES, 'core', 'settings', 'claude',
    'settings.json'), 'utf8'));
  const hooks = (event) => (settings.hooks[event] || []).flatMap((group) => group.hooks);
  assert.ok(hooks('PreToolUse').length > 0);
  for (const hook of hooks('PreToolUse').filter((one) => one.type === 'command')) {
    assert.equal(hook.onFailure, 'block');
  }
  for (const event of Object.keys(settings.hooks).filter((one) => one !== 'PreToolUse')) {
    assert.ok(hooks(event).every((hook) => !('onFailure' in hook)), event);
  }
  const toml = fs.readFileSync(path.join(MODULES, 'core', 'settings', 'codex', 'config.toml'),
    'utf8');
  assert.ok(!/onFailure|on_failure/.test(toml));
});

test('in a run, a guard that does not start blocks the call', () => {
  const home = next('home');
  fs.mkdirSync(path.join(home, 'hooks'), { recursive: true });
  const { claude: exec, codex: command } = guardCommands(home);
  // hooks/ has no adapter, so node exits 1, and Claude Code blocks the call (onFailure).
  const started = childProcess.spawnSync(exec.command, exec.args, { input: '{}',
    encoding: 'utf8' });
  assert.equal(started.status, 1, started.stderr);
  const shell = (env) => childProcess.spawnSync('/bin/sh', ['-c', command],
    { input: '{}', env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  // On Codex, the command exits 2, which blocks the call.
  const ran = shell({ QORY_RUN_ID: 'run-1' });
  assert.equal(ran.status, 2, command);
  assert.match(ran.stderr, /^Report this error in your output: the tool guard did not run\.$/m);
  // Outside a run, the guard does not run.
  assert.equal(shell({}).status, 0, command);
});

test('a session\'s environment file that is no JSON denies the call as a crash', () => {
  const home = harnessHome();
  const file = path.join(next('session-env'), 'session-env.json');
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, '{');
  fs.writeFileSync(path.join(home, 'inputs.json'),
    JSON.stringify({ qory: { run_id: 'run-1', session_env: file } }));
  const ran = childProcess.spawnSync(process.execPath,
    [path.join(home, 'hooks', 'tool-guard-claude.cjs'), WORK],
    { input: JSON.stringify(claude('Bash', { command: 'ls' })), encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  const reason = JSON.parse(ran.stdout).hookSpecificOutput.permissionDecisionReason;
  firstLine(reason, 'Report this error in your output: the tool guard crashed.');
  assert.match(reason, /SyntaxError/);
});

test('in a run, hook input that is not JSON denies the call', () => {
  const home = harnessHome();
  for (const runtime of ['claude', 'codex']) {
    const ran = (env) => spawnHook(path.join(home, 'hooks', `tool-guard-${runtime}.cjs`),
      { input: 'not json', env: { ...process.env, CLAUDE_PROJECT_DIR: WORK, ...env },
        encoding: 'utf8' });
    const inRun = ran({ QORY_RUN_ID: 'run-1' });
    assert.equal(inRun.status, 0, inRun.stderr);
    firstLine(JSON.parse(inRun.stdout).hookSpecificOutput.permissionDecisionReason,
      'Report this error in your output: the tool guard got hook input that is not JSON.');
    assert.equal(ran({ QORY_RUN_ID: '' }).stdout, '');
  }
});

test('a guard that throws denies the call and asks the agent to report the error', () => {
  // An entry file whose check before the guard throws.
  const script = path.join(next('adapter'), 'tool-guard-broken.js');
  fs.mkdirSync(path.dirname(script));
  fs.writeFileSync(script, `require(${JSON.stringify(path.join(HOOKS, 'tool-guard.cjs'))})` +
    `.run(require(${JSON.stringify(path.join(HOOKS, 'runtime-codex.cjs'))}), ` +
    "{ before: () => { throw new Error('a fault of the guard'); } });\n");
  const ran = childProcess.spawnSync(process.execPath, [script], { encoding: 'utf8',
    input: JSON.stringify(codex('Bash', { command: 'ls' })),
    env: { ...process.env, QORY_RUN_ID: 'run-1', CLAUDE_PROJECT_DIR: next('crash') } });
  assert.equal(ran.status, 0, ran.stderr);
  const reason = JSON.parse(ran.stdout).hookSpecificOutput.permissionDecisionReason;
  firstLine(reason, 'Report this error in your output: the tool guard crashed.');
  assert.match(reason, /a fault of the guard/);
});

// refusals returns the path of a new Unix socket whose server has options, the server, and
// run(runtime, input, address), which runs the entry file of runtime with QORY_RUN_SOCKET set
// to address, and returns its stdout and exit status. The folder is in /tmp, because the path
// of a socket has at most about 100 bytes.
async function refusals(t, options = {}) {
  const dir = fs.mkdtempSync('/tmp/tool-guard-');
  const socket = path.join(dir, 's');
  const listener = net.createServer(options);
  t.after(() => {
    listener.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await new Promise((resolve) => { listener.listen(socket, resolve); });
  const { root, home, env } = hookRun();
  const run = (runtime, input, address) => new Promise((resolve) => {
    const script = path.join(home, 'hooks', `tool-guard-${runtime}.cjs`);
    const child = childProcess.execFile(process.execPath,
      hookArgs(script, { ...env, QORY_RUN_ID: 'run-1', QORY_RUN_SOCKET: address }),
      { cwd: root, timeout: HANG_MS }, (error, stdout) => {
        resolve({ stdout, status: child.exitCode });
      });
    child.stdin.end(JSON.stringify({ ...input, cwd: root }));
  });
  return { dir, socket, listener, run };
}

test('on Codex, a refused call is reported to the run, and no other call', async (t) => {
  const { socket, listener, run } = await refusals(t);
  const denied = (ran) => JSON.parse(ran.stdout).hookSpecificOutput.permissionDecisionReason;
  // The first connection has the refusal, so the two calls before it opened none.
  const connection = () => once(listener, 'connection', { signal: AbortSignal.timeout(HANG_MS) });
  let received = connection();
  assert.deepEqual(await run('codex', codex('Bash', { command: 'ls' }), socket),
    { stdout: '', status: 0 });
  firstLine(denied(await run('claude', claude('Write', { file_path: 'a.md', content: 'x' }),
    socket)), 'Start an agent to change');
  for (const [agent, address] of [[undefined, socket], ['worker', `unix:${socket}`]]) {
    received ??= connection();
    const input = codex('apply_patch', patch('.qory/build/a.json'), agent);
    const ran = await run('codex', input, address);
    assert.equal(ran.status, 0);
    const { session_id, tool_name, tool_use_id } = input;
    assert.equal(await text((await received)[0]), `${JSON.stringify({ source: 'hooks',
      record: { hook_event_name: 'ToolDenied', session_id, tool_name, tool_use_id,
        ...(agent ? { agent_id: input.agent_id, agent_type: agent } : {}),
        reason: denied(ran) } })}\n`);
    received = null;
  }
});

test('on Codex, a refusal is the same when its report cannot be sent', async (t) => {
  // The server accepts each connection and reads nothing.
  const { dir, socket, run } = await refusals(t, { pauseOnConnect: true });
  const file = path.join(dir, 'file');
  fs.writeFileSync(file, '');
  const input = codex('apply_patch', patch('.qory/build/a.json'));
  const plain = await run('codex', input);
  assert.equal(plain.status, 0);
  assert.match(plain.stdout, /"permissionDecision":"deny"/);
  for (const address of [path.join(dir, 'none'), file, 'tcp:127.0.0.1:9']) {
    assert.deepEqual(await run('codex', input, address), plain, address);
  }
  // A report of 4 MiB is larger than the buffer of the socket.
  const begun = Date.now();
  assert.deepEqual(await run('codex', { ...input, tool_use_id: 'x'.repeat(4 << 20) }, socket),
    plain);
  assert.ok(Date.now() - begun < 5000, `${Date.now() - begun} ms`);
});

test('on Codex, the working folder is the folder of the hook, not the cwd of a call', () => {
  const home = harnessHome();
  const env = { ...fakeQory(server()), QORY_HARNESS_HOME: home };
  delete env.CLAUDE_PROJECT_DIR;
  const src = path.join(WORK, 'src');
  fs.mkdirSync(src, { recursive: true });
  // Codex runs the hook in the folder of the session, and gives the workdir of a shell call
  // as cwd.
  const run = (runtime, input, extra = {}) => {
    const ran = spawnHook(
      path.join(home, 'hooks', `tool-guard-${runtime}.cjs`),
      { input: JSON.stringify(input), env: { ...env, ...extra }, cwd: WORK, encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stderr);
    return ran.stdout === '' ? null : JSON.parse(ran.stdout).hookSpecificOutput
      .permissionDecisionReason;
  };
  const shell = (command) => ({ ...codex('Bash', { command }, 'implementer'), cwd: src });
  const lockStart = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  firstLine(run('codex', shell(`rm ../${CHECK_PATH}`)), lockStart);
  firstLine(run('codex', shell(`rm ${LOCKED}`)), lockStart);
  firstLine(run('codex', shell('echo x > ../.qory/build/x')), 'Leave .qory/build/ as it is');
  assert.equal(run('codex', shell('echo x > a.ts')), null);
  // Claude Code gives the working folder in CLAUDE_PROJECT_DIR; with none, a run denies each
  // call, and outside a run nothing is denied.
  const write = { ...claude('Edit', { file_path: `../${CHECK_PATH}` }, 'implementer'), cwd: src };
  firstLine(run('claude', write, { CLAUDE_PROJECT_DIR: WORK }), lockStart);
  firstLine(run('claude', write), 'Start the session through qory');
  firstLine(run('claude', claude('Read', { file_path: 'a.ts' })), 'Start the session through qory');
  assert.equal(run('claude', write, { QORY_RUN_ID: '' }), null);
  firstLine(decide({ input: claude('Write', { file_path: 'a.ts' }, 'w'), env: RUN, locked }),
    'Start the session through qory');
});

test('an artifact folder that is a link is no artifact folder', () => {
  const { root, hook } = hookRun();
  fs.mkdirSync(path.join(root, '.qory'));
  // The link points to a folder above the file of the write.
  fs.symlinkSync(tmp, path.join(root, '.qory', 'artifacts'));
  const outside = path.join(next('outside'), 'x.md');
  // The main session cannot write through the link, and the reason says to replace it.
  const reason = firstLine(hook('claude', { ...claudeAgent(null), hook_event_name: 'PreToolUse',
    tool_name: 'Write', tool_input: { file_path: outside, content: 'x' }, tool_use_id: 't1' }),
  'Replace the link at the artifact folder with a folder: a link is no artifact folder.');
  assert.equal(reason.split('\n')[1], 'The main session writes only in the artifact folder, ' +
    `and ${path.join(root, '.qory', 'artifacts')} is a link; this call writes ${outside}.`);
});

test('a path after cd, git -C or env -C is read from that folder', () => {
  const start = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  const base = path.basename(CHECK_PATH);
  for (const command of [`cd checks && rm ${base}`, `cd checks; cp /tmp/a ${base}`,
    `cd src && cd ../checks && echo x > ${base}`, `pushd checks && tee ${base}`,
    `cd ${path.join(WORK, 'checks')} && rm -f ${base}`, `cd checks && sh -c 'rm ${base}'`,
    `git -C checks restore ${base}`, `git -C checks checkout -- ${base}`,
    `git -C src -C ../checks rm ${base}`, `env -C checks rm ${base}`,
    `env --chdir=checks rm ${base}`]) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), start);
  }
  for (const command of [`cd src && rm ${base}`, `git -C src restore ${base}`]) {
    assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
  }
  // env -C makes its command opaque, so the name of a locked file in it is denied.
  firstLine(guard(codex('Bash', { command: `env -C src rm ${base}` }, 'implementer')),
    'Run `checks.cjs run targeted <file>` or ');
});

test('a change of the mode or owner of .qory/ or a folder above it is denied', () => {
  const start = 'Leave the mode and owner of .qory/ and the folders above it as they are.';
  for (const command of ['chmod -w .qory/b*/lock-cache', 'chmod -R -w .qory', 'chmod a-w .',
    `chmod -w ${WORK}`, 'chflags uchg .qory/build/lock-cache', 'chown -R nobody .qory',
    'chmod -w $PWD/.qory/build', 'chmod -w .q*', 'chgrp staff .qory/build',
    'chmod 555 ./src/../.qory/build/lock-cache', 'cd .qory && chmod -w build']) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), start);
  }
  for (const command of ['chmod +x scripts/run.sh', 'chmod -R u+w src', 'chmod 644 *.md']) {
    assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
  }
});

test('a copy into a folder above a locked file, find -delete and sed --in-place are denied',
  () => {
    const start = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
    const base = path.basename(CHECK_PATH);
    for (const command of [`cp /tmp/${base} checks/`, `cp /tmp/${base} checks`,
      `cp -r /tmp/checks .`, `cp -t checks /tmp/${base}`, `install /tmp/${base} checks/`,
      `rsync -a /tmp/new/ checks/`, `cp /tmp/*.ts checks/`, `cp "$SRC" checks/`,
      'find checks -name "*.ts" -delete', `find . -name ${base} -delete`,
      'find checks -exec rm {} +', 'find checks -type f -execdir rm -f {} ;',
      `find . \\( -name ${base} \\) -delete`, `find checks -exec cp /tmp/a ${base} ;`,
      `find checks -exec sed -i s/a/b/ {} +`, `sed --in-place s/a/b/ ${CHECK_PATH}`,
      `sed --in-place=.bak s/a/b/ ${CHECK_PATH}`, `sed -i.bak s/a/b/ ${CHECK_PATH}`,
      `sed -E -i s/a/b/ ${CHECK_PATH}`, `perl -pi -e s/a/b/ ${CHECK_PATH}`,
      `perl -i.bak -pe s/a/b/ ${CHECK_PATH}`]) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), start);
    }
    // find . reaches .qory/build/ first.
    for (const command of ['find . -delete', 'find . -type f -execdir rm -f {} ;',
      'find . -name "b*" -delete']) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), 'Leave .qory/build/ as it is');
    }
    for (const command of ['cp /tmp/a.ts checks/', 'cp /tmp/x.md src/', 'find . -name "*.log"',
      'find checks -name "*.md" -delete', 'find src -delete', 'find . -exec grep -l x {} +',
      'sed -n p checks/corrected-reply.check.ts', 'cp -r /tmp/docs .']) {
      assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
    }
  });

test('a glob of a remover, a restore or a copy that covers a protected path is denied', () => {
  const locked = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  const built = 'Leave .qory/build/ as it is';
  // The test folder lies below /tmp, so a move names a folder of the working folder.
  for (const command of ['mv chec* old', 'git checkout -- ch*', 'git restore chec?s',
    'rm checks/*.ts', 'rm -f checks/corrected-*', 'cp /tmp/corrected-reply.check.ts che*/',
    'rm -rf [c]hecks']) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  for (const command of ['rm -rf .q*', 'rm -rf .[!.]*', 'rm -rf .qory/b*', 'mv .q* old',
    'rm -f .qory/build/lock-cache/*.json', 'shopt -s dotglob; rm -rf */build',
    'setopt globdots && rm -rf *', 'GLOBIGNORE=x rm -rf */build']) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), built);
  }
  // As in the shell, a wildcard matches no leading dot without dotglob.
  const none = (command) => decide({ input: codex('Bash', { command }, 'implementer'),
    env: RUN, root: WORK, locked: () => ({ files: [] }) });
  assert.equal(none('rm -rf */build'), null);
  assert.equal(none('rm -rf *'), null);
  firstLine(guard(codex('Bash', { command: 'rm -rf *' }, 'implementer')), locked);
  for (const command of ['rm -rf node_mod*', 'rm -rf dist*', 'rm src/*.ts', 'mv src/a* old',
    'git checkout -- src/*', 'cp /tmp/a.ts src*/', 'rm -rf checks-old*']) {
    assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
  }
});

test('a crafted glob is read in linear time, and a bad bracket matches nothing', () => {
  const name = `${'a'.repeat(44)}.ts`;
  const file = path.join(WORK, 'checks', name);
  const lock = () => ({ what: 'acceptance-lock version 1', files: [file] });
  const command = `rm checks/${'*?'.repeat(12)}X`;
  const start = process.hrtime.bigint();
  assert.equal(decide({ input: codex('Bash', { command }, 'implementer'), env: RUN, root: WORK,
    locked: lock }), null);
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  assert.ok(ms < 100, `${ms} ms`);
  firstLine(decide({ input: codex('Bash', { command: `rm checks/${'*?'.repeat(12)}` },
    'implementer'), env: RUN, root: WORK, locked: lock }), 'Leave the locked file as it is');
  for (const command of ['rm -f [z-a]x', 'rm checks/[z-a]*', 'rm -rf [', 'rm -rf checks/[]']) {
    assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
  }
  firstLine(guard(codex('Bash', { command: 'rm -rf [b-d]hecks' }, 'implementer')),
    'Leave the locked file as it is');
});

test('a ~ at the start of a word is the home folder, as the shell expands it', () => {
  // The home folder is the folder above WORK, so ~/<name of WORK> is WORK.
  const env = { ...RUN, HOME: path.dirname(WORK) };
  const at = `~/${path.basename(WORK)}`;
  const run = (command) => guard(codex('Bash', { command }, 'implementer'), env);
  for (const command of [`rm -rf ${at}/checks`, `echo x >${at}/${CHECK_PATH}`,
    `time -o ${at}/${CHECK_PATH} ls`, `cd ${at} && rm -rf checks`, `rm -rf ${at}/ch*`]) {
    firstLine(run(command), 'Leave the locked file as it is');
  }
  firstLine(run(`echo x > ${at}/.qory/build/lock-cache/cache.json`), 'Leave .qory/build/ as it is');
  firstLine(run(`node x.js ${at}/checks`), 'Run `checks.cjs run targeted <file>` or ');
  // A ~+ is the folder that the shell runs the command in.
  for (const command of ['rm -rf ~+/checks', `cd src && rm -rf ~+/../${CHECK_PATH}`,
    `cd ~+/src && rm ../${CHECK_PATH}`]) {
    firstLine(run(command), 'Leave the locked file as it is');
  }
  firstLine(run('echo x > ~+/.qory/build/lock-cache/cache.json'), 'Leave .qory/build/ as it is');
  assert.equal(run('rm -rf ~+/src'), null);
  // A quoted ~, a ~user and $HOME stay as the call has them.
  for (const command of [`rm -rf "${at}/checks"`, `rm -rf ~user/${path.basename(WORK)}/checks`,
    `rm -rf $HOME/${path.basename(WORK)}/checks`, `rm -rf ${at}/src`, 'rm -rf "~+/checks"']) {
    assert.equal(run(command), null, command);
  }
});

test('a call that reaches .reports/ is denied on Claude Code and on Codex', () => {
  const shell = SHELL_START;
  const starts = (reason, start) => firstLine(reason, start);
  // Each deny of a shell command is one line that names the program, and no runtime's name
  // for a write tool.
  assert.equal(reportsGuard.shellWriteReason('rm'),
    'This command writes into .reports/ with rm; write files there with your file tool.');
  assert.equal(reportsGuard.shellWriteReason('a redirect'),
    'This command writes into .reports/ with a redirect; write files there with your file tool.');
  assert.equal(reportsGuard.shellOpaqueReason('python3'),
    'python3 can write files the guard cannot read; read .reports/ with cat or jq.');
  assert.equal(reportsGuard.shellOpaqueReason(null),
    'This command can write files the guard cannot read; read .reports/ with cat or jq.');
  for (const text of [reportsGuard.shellWriteReason('rm'), reportsGuard.shellOpaqueReason('rm')]) {
    assert.doesNotMatch(text, /\n|Write tool|write_file|apply_patch|Edit tool/, text);
  }
  for (const make of [claude, codex]) {
    for (const command of ['echo {} > .qory/artifacts/.reports/results.json',
      'rm -rf .qory/artifacts/.reports', 'mkdir -p .qory/artifacts/.reports',
      'mkdir -p /tmp/qory-artifacts/.reports']) {
      starts(guard(make('Bash', { command }, 'implementer')), shell);
    }
    starts(guard(make('Write', { file_path: '.qory/artifacts/.reports/results.json',
      content: '{}' }, 'implementer')), 'Write no file under .reports/');
    // The body of a here-document that bash runs is read; one that cat writes is text.
    starts(guard(make('Bash', { command: "bash <<'EOF'\nrm -rf .qory/artifacts/.reports\nEOF" },
      'implementer')), shell);
    // A call of read-only commands only reads .reports/, as the running-checks skill says.
    for (const command of ['ls .reports', 'cat .qory/artifacts/.reports/build-ledger.json',
      "jq '.steps | length' .qory/artifacts/.reports/build-ledger.json",
      'tail .qory/artifacts/.reports/runs/x.log', 'grep -rn red .qory/artifacts/.reports/runs',
      'cd .qory/artifacts && head -n 20 .reports/results.json', 'ls .qory/artifacts/.r*']) {
      assert.equal(guard(make('Bash', { command }, 'implementer')), null, command);
    }
    // Each other write names its program on both runtimes, and outside a run nothing is denied.
    for (const [command, tool] of [['echo x >> .reports/a.md', 'a redirect'], ['tee .reports/x', 'tee'],
      ['cp a .reports/', 'cp'], ['mv .reports/a b', 'mv'], ['rm .reports/a.json', 'rm'],
      ["sed -i 's/a/b/' .reports/a.md", 'sed'], ["sh -c 'echo x > .reports/a'", 'a redirect'],
      ['echo "$(ls; rm .reports/end.json)"', 'rm'], ['cd .qory/artifacts/.reports && rm a.json', 'rm']]) {
      assert.equal(guard(make('Bash', { command }, 'implementer')),
        reportsGuard.shellWriteReason(tool), command);
      assert.equal(guard(make('Bash', { command }, 'implementer'), {}), null, command);
    }
    assert.equal(guard(make('Bash', { command: 'node -e "require(\'fs\').writeFileSync(' +
      '\'.reports/a.json\', \'x\')"' }, 'implementer')), reportsGuard.shellOpaqueReason('node'));
    // A | or line break inside single quotes is text, as in the grep of run 30.
    const log = '.qory/artifacts/.reports/runs/x-0.log';
    for (const command of [`grep -n -I -- 'passed\\|failed (' ${log}`, `grep -n 'a\nb' ${log}`]) {
      assert.equal(guard(make('Bash', { command }, 'implementer')), null, command);
    }
    // A copy out of .reports/ reaches no file in .reports/.
    assert.equal(guard(make('Bash', { command: 'cat .qory/artifacts/.reports/f.json > copy.json' },
      'implementer')), null);
    // A write that a backtick or a (( hides behind a quote is read, as the shell reads it.
    for (const [command, tool] of [[`cat \`cat 'b\` ; rm ${log} ; cat \`c' x\``, 'rm'],
      ["(( true ' )) ; rm -rf .qory/artifacts/.reports ; (( ' ))", 'rm'],
      ["(( echo ' )) ; echo forged > .qory/artifacts/.reports/f.json ; (( ' ))", 'a redirect'],
      ["ls ; (( true ' )) ; mv .qory/artifacts/.reports/f.json g ; (( ' ))", 'mv']]) {
      assert.equal(guard(make('Bash', { command }, 'implementer')),
        reportsGuard.shellWriteReason(tool), command);
    }
    // A command substitution is read as a command of its own: its write into .reports/ is
    // denied, and a read with a quoted | in it passes.
    for (const command of [`grep -n 'a|b' "$(rm -rf ${log})" x`,
      `grep -n 'a|b' "\`rm -rf ${log}\`" x`, `grep -n 'a|b' $(rm -rf ${log}) x`]) {
      assert.equal(guard(make('Bash', { command }, 'implementer')),
        reportsGuard.shellWriteReason('rm'), command);
    }
    // A redirect glued to its target, or after a quote with a ; | ( or ), writes into
    // .reports/; a program with .reports in the text of any command of the call is denied.
    for (const command of [
      'echo x >.reports/a.json',
      'cat /tmp/x 1>.reports/a.json',
      'cat /tmp/x &>.reports/a.json',
      'cat /tmp/x &>>.reports/a.json',
      'cat /tmp/x >|.reports/a.json',
      'cat /tmp/x 1<>.reports/a.json',
      'cat /tmp/x <>.reports/a.json',
      'exec 3>.reports/a.json; echo x >&3',
      'gunzip -c /tmp/x.gz >.reports/a.json',
      'echo "a; cat" > .reports/a.md',
      'echo "x | cat" > .reports/a.md',
      'echo "done; ls" >> .reports/end.json',
      'echo "see (ls) cat" > .reports/a.md',
      'echo "step (1) done" > .reports/a.md']) {
      assert.equal(guard(make('Bash', { command }, 'implementer')),
        reportsGuard.shellWriteReason('a redirect'), command);
    }
    for (const [command, tool] of [
      ['cd .reports && python3 w.py', 'python3'],
      ['cd .reports; python3 /tmp/w.py', 'python3'],
      ['pushd .reports && make', 'make'],
      ['ls .reports; python3 /tmp/w.py', 'python3'],
      ['cat .reports/a.json; python3 /tmp/w.py', 'python3'],
      ['cd .reports && curl -o a.json http://x', 'curl'],
      ['cd .reports && node -r /tmp/e.js /x/checks.cjs', 'node']]) {
      assert.equal(guard(make('Bash', { command }, 'implementer')),
        reportsGuard.shellOpaqueReason(tool), command);
    }
    // A program whose writes the guard cannot read is denied.
    for (const [command, tool] of [['ls .qory/artifacts/.reports | xargs rm', 'xargs rm'],
      ['rg --pre rm x .qory/artifacts/.reports', 'rg'],
      ['sort -o .qory/artifacts/.reports/f.json x', 'sort']]) {
      assert.equal(guard(make('Bash', { command }, 'implementer')),
        reportsGuard.shellOpaqueReason(tool), command);
    }
    // A * matches no leading dot, so it reaches no .reports folder.
    for (const command of ['ls .qory/artifacts/*', 'rm x{a,b}', 'cat src/*.ts',
      "cat > notes.md <<'EOF'\nClean .reports/ with checks.cjs.\nEOF"]) {
      assert.equal(guard(make('Bash', { command }, 'implementer')), null, command);
    }
  }
  starts(guard(codex('apply_patch', patch('.qory/artifacts/.reports/starts.json'),
    'implementer')), 'Write no file under .reports/');
  // A patch that the shell runs: its files are checked, though the guard reads its body as
  // text. So is a file that cat or tee writes from a body.
  const report = '.qory/artifacts/.reports/results.json';
  for (const lines of [[`*** Add File: ${report}`, '+{}'],
    [`*** Update File: ${report}`, '@@', '-a', '+b'],
    ['*** Update File: src/a.ts', `*** Move to: ${report}`, '@@', '-a', '+b']]) {
    const command = ["apply_patch <<'EOF'", '*** Begin Patch', ...lines, '*** End Patch', 'EOF']
      .join('\n');
    starts(guard(codex('Bash', { command }, 'implementer')), 'Write no file under .reports/');
  }
  for (const command of [`tee ${report} <<'EOF'\n{}\nEOF`, `cat <<'EOF' >> ${report}\n{}\nEOF`]) {
    starts(guard(codex('Bash', { command }, 'implementer')), shell);
  }
});

test('a write through a dangling link into .qory/build/ is denied', () => {
  const built = 'Leave .qory/build/ as it is';
  const links = [['dangle-a', path.join(WORK, '.qory', 'build', 'lock-cache', 'missing.json')],
    ['dangle-b', path.join('.qory', 'build', 'no-folder', 'x.json')]];
  for (const [name, target] of links) fs.symlinkSync(target, path.join(WORK, name));
  try {
    for (const [name] of links) {
      for (const command of [`echo x > ${name}`, `cp a.ts ${name}`, `tee ${name} < a.ts`]) {
        firstLine(guard(codex('Bash', { command }, 'implementer')), built);
      }
      firstLine(guard(claude('Write', { file_path: path.join(WORK, name), content: '{}' },
        'implementer')), built);
      firstLine(guard(codex('apply_patch', patch(name), 'implementer')), built);
    }
  } finally {
    for (const [name] of links) fs.unlinkSync(path.join(WORK, name));
  }
});

test('the first line of each deny has at most 100 characters and says what to do', () => {
  const reports = require(path.join(HOOKS, 'reports-guard.cjs'));
  const texts = { ...guardModule.REASONS, WRITE_REASON: reports.WRITE_REASON,
    FAILED_REASON: reports.FAILED_REASON, SPECIAL_REASON: reports.SPECIAL_REASON };
  assert.ok(Object.keys(texts).length >= 21, Object.keys(texts).join(' '));
  for (const [name, text] of Object.entries(texts)) {
    const [first, ...rest] = text.split('\n');
    assert.ok(first.length <= 100, `${name}: ${first.length} characters: ${first}`);
    // The first line starts with a verb in the imperative, as "Run", "Leave" or "Copy,".
    assert.match(first, /^[A-Z][a-z]+[ ,]/, name);
    assert.ok(rest.length > 0, `${name} has a second line`);
  }
  // The shell denies of .reports/ are one line each, which names the program or the redirect.
  for (const tool of ['rm', 'a redirect', 'python3']) {
    for (const text of [reports.shellWriteReason(tool), reports.shellOpaqueReason(tool)]) {
      assert.ok(!text.includes('\n') && text.length <= 100, `${text.length} characters: ${text}`);
    }
  }
});

test('a read-only command with a variable setting is opaque', () => {
  const opaque = 'Run `checks.cjs run targeted <file>` or ';
  const set = (target) => [`printf '\\x2d-pre=rm' | RIPGREP_CONFIG_PATH=/dev/stdin rg x ${target}`,
    `export RIPGREP_CONFIG_PATH=/dev/stdin; rg x ${target}`,
    `env RIPGREP_CONFIG_PATH=/dev/stdin rg x ${target}`, `declare -x R=1; rg x ${target}`,
    `typeset -gx R=1; grep -r x ${target}`, `set -a; R=1; rg x ${target}`,
    `set -o allexport; rg x ${target}`, `GREP_OPTIONS=x grep -r y ${target}`,
    `PAGER=x cat ${target}`];
  for (const make of [claude, codex]) {
    for (const command of set('checks')) {
      firstLine(guard(make('Bash', { command }, 'implementer')), opaque);
    }
    for (const command of set('.qory/build')) {
      firstLine(guard(make('Bash', { command }, 'implementer')), 'Leave .qory/build/ as it is');
    }
    for (const command of set('.qory/artifacts/.reports')) {
      const reason = guard(make('Bash', { command }, 'implementer'));
      assert.ok(reason && reason.endsWith(OPAQUE_END), `${command}: ${reason}`);
    }
    // A variable before another command, or exported for a path that reaches nothing, passes.
    for (const command of ['rg x checks', 'LC_ALL=C grep -rn x src', 'export X=1; rg x src',
      'ls .qory/artifacts/.reports', 'X=1; rg x checks']) {
      assert.equal(guard(make('Bash', { command }, 'implementer')), null, command);
    }
  }
});

test('env, sudo or doas with an option that the guard does not read is opaque', () => {
  const opaque = 'Run `checks.cjs run targeted <file>` or ';
  for (const make of [claude, codex]) {
    for (const command of [
      "printf '\\x2d-pre=rm' | env -S'RIPGREP_CONFIG_PATH=/dev/stdin rg' x checks",
      "env --split-string='rg --pre=rm' x checks", 'env -C . rg x checks',
      'env --chdir=. rg x checks', 'env -P /bin rg x checks', 'env --default-signal rg x checks',
      'env -iS rg x checks', 'env -Z rg x checks', 'sudo -E rg x checks',
      'sudo --preserve-env=R rg x checks', 'sudo -i rg x checks', 'sudo -s rg x checks',
      'sudo -D . rg x checks', 'doas -s rg x checks', "env -S'rm -rf checks'"]) {
      firstLine(guard(make('Bash', { command }, 'implementer')), opaque);
    }
    for (const command of ['env -i rg x checks', 'env -u X -0 rg x checks', 'env - rg x checks',
      'env -- rg x checks', 'env -iu X rg x checks', 'env --unset=X rg x checks',
      'sudo -u root rg x checks', 'sudo -n rg x checks', 'doas -u root rg x checks']) {
      assert.equal(guard(make('Bash', { command }, 'implementer')), null, command);
    }
  }
});

test('shell options are read in any spelling that zsh accepts, and set -k makes NAME=value',
  () => {
    const opaque = 'Run `checks.cjs run targeted <file>` or ';
    const lost = 'Write with a path that starts with /: the guard cannot tell the folder';
    const built = 'Leave .qory/build/ as it is';
    for (const make of [claude, codex]) {
      for (const command of ['set -o ALL_EXPORT; X=1; rg x checks',
        'set -o all_export; X=1; rg x checks', 'set -o All_Export; X=1; rg x checks',
        'set +o noallexport; X=1; rg x checks', 'set -eao pipefail; X=1; rg x checks',
        'set -k; rg x checks', 'set -k\nrg x checks', 'set -ek\n\nrg x checks',
        'set -o KEYWORD_ARGS; rg x checks', 'set -o keyword_args\nrg x checks',
        "bash -a -c 'X=1; rg x checks'", "zsh -o all_export -c 'X=1; rg x checks'",
        "bash -kc 'rg x checks'"]) {
        firstLine(guard(make('Bash', { command }, 'implementer')), opaque);
      }
      for (const command of ['setopt AUTO__CD; .qory; touch build/x',
        'set -J; .qory; touch build/x', 'setopt A_u_t_o_C_d; .qory; touch build/x',
        "setopt 'auto'cd; .qory; touch build/x"]) {
        const reason = guard(make('Bash', { command }, 'implementer'));
        assert.ok(typeof reason === 'string' && [lost, built].some((one) => reason.startsWith(one)),
          `${command}: ${reason}`);
      }
      for (const command of ['setopt GLOB__DOTS && rm -rf */build', 'set -4; rm -rf */build',
        'setopt Glob_Dots; rm -rf */build']) {
        firstLine(guard(make('Bash', { command }, 'implementer')), built);
      }
      for (const command of ['set -euo pipefail; rg x checks', 'set -e\nrg x checks',
        'set -o pipefail; X=1; rg x checks']) {
        assert.equal(guard(make('Bash', { command }, 'implementer')), null, command);
      }
    }
  });

test('after eval, source, . or a cd to a vague folder, an opaque command is still read', () => {
  const opaque = 'Run `checks.cjs run targeted <file>` or ';
  const built = 'Leave .qory/build/ as it is';
  for (const make of [claude, codex]) {
    for (const command of [". /dev/null; python3 -c 'import shutil;shutil.rmtree(\"checks\")'",
      'source /dev/null; rg --pre=rm x checks', 'eval true; node x.js ./checks',
      'cd "$X"; python3 -c x checks/', `cd "$X"; python3 x.py ${LOCKED}`]) {
      firstLine(guard(make('Bash', { command }, 'implementer')), opaque);
    }
    for (const command of ['cd "$PWD"; python3 -c x .qory/build',
      '. ./env.sh; node x.js .qory/build/lock-cache', 'eval x; python3 -c x ./.qory']) {
      firstLine(guard(make('Bash', { command }, 'implementer')), built);
    }
    for (const command of ['source /dev/null; python3 -c x src', 'cd "$X"; node y.js lib']) {
      assert.equal(guard(make('Bash', { command }, 'implementer')), null, command);
    }
  }
});

test('a recursive cp with -T copies into the locked folder', () => {
  for (const command of ['cp -rT src checks', 'cp -r -T src checks', 'cp -aT src checks/',
    'cp --recursive --no-target-directory src checks', 'cp -RT src ./checks']) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), 'Leave the locked file as it is');
  }
  for (const command of ['cp -rT src out', 'cp -rT checks out', 'cp -T src/a.ts checks']) {
    assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
  }
});

test('a shell gets each word after its -c text as a path it can write', () => {
  const opaque = 'Run `checks.cjs run targeted <file>` or ';
  const built = 'Leave .qory/build/ as it is';
  const locked = 'Leave the locked file as it is';
  for (const shell of ['sh', 'bash', 'zsh', 'dash', '/bin/sh']) {
    firstLine(guard(codex('Bash', { command: `${shell} -c ': > "$1"' _ ${CHECK_PATH}` },
      'implementer')), opaque);
    firstLine(guard(codex('Bash', { command: `${shell} -c 'echo x > $0' ${CHECK_PATH}` },
      'implementer')), opaque);
    firstLine(guard(codex('Bash', { command: `${shell} -c ': > "$1"' _ .qory/build/x.json` },
      'implementer')), built);
    // find gets the paths that it walks to the shell of its -exec.
    for (const command of [`find ${CHECK_PATH} -exec ${shell} -c 'cat /dev/null > $0' {} \\;`,
      `find checks -exec ${shell} -c 'echo > "$1"' _ {} +`,
      `find . -name '*.ts' -execdir ${shell} -c ': > "$0"' {} \\;`]) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
    }
    firstLine(guard(codex('Bash', { command: `find .qory/build -exec ${shell} -c ': > $0' {} +` },
      'implementer')), built);
    for (const command of [`${shell} -c 'echo hi'`, `${shell} -c 'echo $1' _ src/a.ts`,
      `find src -exec ${shell} -c 'wc -l "$0"' {} \\;`]) {
      assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
    }
  }
});

test('each redirect of bash and zsh that writes a file is read as one', () => {
  const locked = 'Leave the locked file as it is';
  for (const op of ['>!', '>>!', '>|', '>>|', '&>', '&>>', '&>!', '&>|', '&>>!', '&>>|', '>&',
    '>>&', '>&!', '>&|', '>>&!', '>>&|', '2>!', '1>|', '<>']) {
    for (const command of [`echo x ${op} ${CHECK_PATH}`, `echo x ${op}${CHECK_PATH}`]) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
    }
  }
  firstLine(guard(codex('Bash', { command: 'echo 0 >! .qory/build/lock-cache/cache.json' },
    'implementer')), 'Leave .qory/build/ as it is');
  // A >& to a stream, or a > in quotes, writes no file.
  for (const command of ['echo x >&2', 'echo x 2>&1', 'echo x >&-', 'echo x >& 2',
    `echo "x >! ${CHECK_PATH}"`]) {
    assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
  }
});

test('quotes and backslashes inside a word, and simple braces, are read as the shell does', () => {
  const locked = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  const base = path.basename(CHECK_PATH);
  for (const command of [`rm c"h"ecks/${base}`, `rm \\checks/${base}`, `rm "che"*/${base}`,
    'rm -rf {checks,x}', `rm checks/{a,${base}}`, `echo x > ch'ecks'/${base}`,
    `cp /tmp/a "checks"/${base}`, `rm -rf x{,y,z}/../checks`, `rm 'checks'/c"orrected"*`]) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  // A quoted wildcard is a character of the name.
  for (const command of [`rm 'chec*'`, `rm "checks/*"`, 'rm chec\\*', 'rm -rf {src,dist}',
    'echo "{checks,x}" > notes.md']) {
    assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
  }
});

test('braces are expanded in linear time, and a brace past the cap or nested is a wildcard',
  () => {
    const locked = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
    for (const command of [(scale) => `rm ${'{a,b}'.repeat(sized(30, scale))}`,
      (scale) => `rm {${','.repeat(sized(100 * 1024, scale))}}`,
      (scale) => `rm ${'{'.repeat(sized(100 * 1024, scale))}`,
      (scale) => `rm ${'{a,'.repeat(sized(20 * 1024, scale))}`]) {
      linearTime(command(1).slice(0, 20), (scale) => {
        const input = codex('Bash', { command: command(scale) }, 'implementer');
        return () => guard(input);
      });
    }
    const many = Array.from({ length: 64 }, (_, at) => `z${at}`).join(',');
    for (const command of [`rm -rf {${many},checks}`, `rm -rf ${'{a,b}'.repeat(6)}{checks,x}`,
      'rm -rf {checks,{x,y}}', 'rm -rf "a"{checks,x}/../checks']) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
    }
    assert.equal(guard(codex('Bash', { command: 'rm -rf {src,{x,y}}/a.ts' }, 'implementer')),
      null);
  });

test('a write through an entry that an earlier command of the call makes is denied', () => {
  const start = 'Copy, move or link in one call, and write below the result in a later call.';
  const base = path.basename(CHECK_PATH);
  // A link to the locked folder that an earlier call made.
  const old = path.join(WORK, 'old-link');
  fs.symlinkSync('checks', old);
  try {
    for (const command of [`ln -s checks l && echo x > l/${base}`,
      'ln -s .qory q && echo 0 > q/build/lock-cache/cache.json',
      `cp -al checks c2 && echo x > c2/${base}`, `ln -s checks l; cd l && echo x > ${base}`,
      'rsync -a checks/ c3/ && rm c3/*', 'ln -s "$D" l && echo x > l/a.ts',
      `cp -a old-link l2 && echo x > l2/${base}`, `cp -R old-link l2 && echo x > l2/${base}`,
      `cp -P old-link l2 && echo x > l2/${base}`, 'cp -r checks c4 && echo x > c4/a.ts',
      'rsync -a src/ out/ && echo done > out/stamp', 'tar -xf a.tar && echo x > src/a.ts',
      'unzip a.zip -d out && echo x > out/a.ts', 'node x.js l5 && echo x > l5/a.ts',
      'cp -a a.ts $D && echo x > src/b.ts', 'mklink l6 src && echo x > src/b.ts',
      'cp --preserve=mode,links a.ts b.ts && echo x > b.ts', 'cp -Q a.ts b.ts && echo x > b.ts',
      'cp --no-such-option a.ts b.ts && echo x > b.ts']) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), start);
    }
    for (const command of ['ln -s ../shared lib && echo x > src/a.ts', 'ln -s a b',
      'mkdir -p out && ln -s ../out o', 'echo x > l/a.ts; ln -s checks l',
      'rsync -a src/ out/ && echo done > stamp', 'tar -czf a.tgz src && echo x > src/a.ts',
      'unzip a.zip -d out && echo x > src/a.ts', 'node x.js && echo x > src/a.ts',
      'mkdir out && echo x > out/a.ts', 'touch a.ts && echo x > a.ts',
      // A cp with no option that keeps links follows each link and writes regular files.
      'cp a.ts b.ts && echo x >> b.ts', 'cp -pv a.ts b.ts && echo x > b.ts',
      'cp --preserve=mode a.ts b.ts && echo x > b.ts', 'cp -S .bak a.ts b.ts && echo x > b.ts',
      'cp -t out a.ts && echo x > out/a.ts', 'cp --suffix .bak -f a.ts b.ts && echo x > b.ts']) {
      assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
    }
  } finally {
    fs.unlinkSync(old);
  }
});

test('a folder that the guard cannot follow is unknown: a relative write there is denied',
  () => {
    const lost = 'Write with a path that starts with /: the guard cannot tell the folder';
    const built = 'Leave .qory/build/ as it is';
    for (const command of ['builtin cd .qory && touch build/pwned', 'eval cd .qory; touch build/x',
      'CDPATH=.qory cd build && touch lock-cache/pwned', 'cd "$X" && echo x > a',
      'for d in a b; do cd src; done; rm a.ts', 'f() { cd .qory; }; f; touch build/x',
      'source ./env.sh; rm a.ts', 'echo | cd .qory; touch build/x', 'cd; rm a.ts',
      'setopt auto_cd; .qory; touch build/x', 'if true; then cd .qory; fi; rm -rf build']) {
      const reason = guard(codex('Bash', { command }, 'implementer'));
      assert.ok(typeof reason === 'string' && [lost, built].some((one) => reason.startsWith(one)),
        `${command}: ${reason}`);
    }
    firstLine(guard(codex('Bash', { command: 'command cd .qory/build && touch lock-cache/pwned' },
      'implementer')), built);
    for (const command of ['cd src && echo x > a.ts', 'cd "$X" && echo x > /tmp/a',
      'eval "$(x)"; ls', 'cd src; rm "$f"']) {
      assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
    }
  });

test('a cd whose folder cannot be read leaves the folder unknown, with no crash', () => {
  const noperm = path.join(WORK, 'noperm');
  fs.mkdirSync(noperm, { recursive: true });
  fs.chmodSync(noperm, 0o000);
  try {
    for (const command of ['cd noperm/x && echo x > a.ts', `cd ${'a'.repeat(300)} && rm a.ts`,
      'cd a\0b && rm a.ts']) {
      assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
    }
  } finally {
    fs.chmodSync(noperm, 0o755);
    fs.rmSync(noperm, { recursive: true, force: true });
  }
});

test("a word in $'...' is read as the shell reads it", () => {
  const locked = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  const base = path.basename(CHECK_PATH);
  for (const command of [`rm $'checks'/${base}`, `rm $'che\\x63ks'/${base}`,
    `rm $'che\\143ks/'${base}`, `rm c$'h'ecks/${base}`]) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  assert.equal(guard(codex('Bash', { command: "rm $'chec*'" }, 'implementer')), null);
});

test('the guard reads 256 KB of one character beside a here-document in linear time', () => {
  const run = 256 * 1024;
  for (const char of ['1', '<', '>', '&', "'", '\\']) {
    for (const command of [(word) => `cat > a <<'EOF'\nx\nEOF\necho ${word}`,
      (word) => `cat > a <<'EOF' ${word}\nx\nEOF`, (word) => `cat > a${word} <<'EOF'\nx\nEOF`]) {
      linearTime(JSON.stringify(char), (scale) => {
        const input = codex('Bash', { command: command(char.repeat(sized(run, scale))) },
          'implementer');
        return () => guard(input);
      });
    }
  }
});

test('a call of 1 MB with many words or operators returns a decision', () => {
  const MB = 1 << 20;
  for (const command of [`sudo -e ${'a '.repeat(MB / 2)}`, `sudoedit ${'a '.repeat(MB / 2)}`,
    `cat ${'<<a '.repeat(MB / 4)}\na`, `sh -c "${"sh -c 'a' ".repeat(MB / 10)}"`]) {
    const reason = guard(codex('Bash', { command }, 'implementer'));
    assert.ok(reason === null || typeof reason === 'string');
  }
});

test('a path of 1 MB returns a decision in linear time, and .. parts reach a locked file',
  () => {
    const locked = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
    const deep = (scale) => 'a/'.repeat(sized(500000, scale));
    const back = (scale) => `${'a/'.repeat(sized(3000, scale))}` +
      `${'../'.repeat(sized(3000, scale))}${CHECK_PATH}`;
    // timed checks the time of the input that make returns, and returns its full decision.
    const timed = (make) => {
      linearTime(make(1).tool_name, (scale) => {
        const input = make(scale);
        return () => guard(input);
      });
      return guard(make(1));
    };
    assert.equal(timed((scale) => claude('Write', { file_path: path.join(WORK, deep(scale)),
      content: 'x' }, 'implementer')), null);
    firstLine(timed((scale) => codex('Bash', { command: `rm ${CHECK_PATH} ${deep(scale)}` },
      'implementer')), locked);
    firstLine(timed((scale) => claude('Write', { file_path: path.join(WORK, back(scale)),
      content: 'x' }, 'implementer')), locked);
    firstLine(timed((scale) => codex('Bash', { command: `rm ${back(scale)}` }, 'implementer')),
      locked);
  });

test('a call past the work limit is denied by the count of its work', () => {
  const files = Array.from({ length: 20 }, (_, at) => path.join(WORK, 'checks', `f${at}.check.ts`));
  const word = `zq${'{a,b}'.repeat(6)}*/* `;
  const command = `cd a1; cd a2; cd a3; cd a4; rm -f ${word.repeat(Math.ceil((128 << 10) /
    word.length))}; rm checks/f19.check.ts`;
  // The clock of the guard stands still, so only the count of work can stop the call.
  const reason = decide({ input: codex('Bash', { command }, 'implementer'), env: RUN, root: WORK,
    locked: () => ({ what: 'acceptance-lock version 1', files }), now: () => 0 });
  firstLine(reason, 'Split this command into smaller calls: the guard stopped before it read');
});

test('many commands with paths end in linear time in under 300 MB of heap', () => {
  // The heap limit ends the process when the guard keeps a list per command, as it did with
  // a copy of the paths made before each command.
  const script = `
    const assert = require('node:assert/strict');
    const guard = require(${JSON.stringify(path.join(HOOKS, 'tool-guard.cjs'))});
    const adapter = require(${JSON.stringify(path.join(HOOKS, 'runtime-claude.cjs'))});
    const [root, locked, runFolder] = process.argv.slice(1);
    const cpuMs = ${cpuMs};
    ${linearTime}
    const sized = ${sized};
    let count = 0;
    for (const command of [(scale) => 'A=1 B=2 rg -n x src ; '.repeat(sized(40000, scale)),
      (scale) => 'node x src/y ; '.repeat(sized(20000, scale))]) {
      for (const agent of ['implementer', null]) {
        linearTime(String(agent), (scale) => {
          const input = { tool_name: 'Bash', tool_input: { command: command(scale) }, cwd: root,
            ...(agent ? { agent_id: 'a1', agent_type: agent } : {}) };
          return () => guard.decide({ input, env: { QORY_RUN_ID: 'r', HOME: process.env.HOME },
            locked: () => ({ what: 'lock', files: [locked] }), root, runFolder, adapter });
        });
        count += 1;
      }
    }
    process.stdout.write(String(count));`;
  const ran = childProcess.spawnSync(process.execPath, ['--max-old-space-size=300', '-e', script,
    WORK, LOCKED, RUN_FOLDER], { encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr.slice(-2000));
  assert.equal(ran.stdout, '4');
});

test('each loop of the guard ends in linear time on a large call', () => {
  // A working folder whose .qory/build/ has 1,200 files, and a link L whose target goes 200
  // folders down and up again, so that each L costs 400 reads of the disk.
  const root = next('loops');
  const build = path.join(root, '.qory', 'build');
  fs.mkdirSync(build, { recursive: true });
  for (let at = 0; at < 1200; at += 1) fs.writeFileSync(path.join(build, `s${at}.json`), '{}');
  fs.mkdirSync(path.join(root, 'd', ...Array(200).fill('a')), { recursive: true });
  fs.symlinkSync(['d', ...Array(200).fill('a'), ...Array(201).fill('..')].join('/'),
    path.join(root, 'L'));
  fs.mkdirSync(path.join(root, 'checks'));
  const files = [path.join(root, 'checks', 'a.check.ts')];
  fs.writeFileSync(files[0], CHECK_TEXT);
  const deep = Array(41).fill('L').join('/');
  const patched = (scale) => `*** Begin Patch\n${`*** Add File: ${deep}/x\n`
    .repeat(sized(1000, scale))}*** End Patch\n`;
  const calls = [['Bash', (scale) => `find . -name ${'['.repeat(sized(60000, scale))} -delete`],
    ['Bash', (scale) => `find . ${'-name z '.repeat(sized(12500, scale))}-delete`],
    ['Bash', (scale) => `git ${'-C d '.repeat(sized(20000, scale))}rm x`],
    ['Bash', (scale) => `env ${'-C d '.repeat(sized(20000, scale))}touch x`],
    ['Bash', (scale) => `find . ${'-exec rm + '.repeat(sized(10000, scale))}-delete`],
    ['Bash', (scale) => `cd d/${Array(200).fill('a').join('/')}; ` +
      `${'cd a; cd ..; '.repeat(sized(8000, scale))}touch x`],
    ['apply_patch', patched]];
  for (const [tool, command] of calls) {
    linearTime(command(1).slice(0, 30), (scale) => {
      const args = { command: command(scale) };
      return () => decide({ input: { ...codex(tool, args, 'implementer'), cwd: root }, env: RUN,
        root, locked: () => ({ what: 'acceptance-lock version 1', files }) });
    });
  }
});

test('the body of a here-document with a quoted end is text only for cat or tee', () => {
  const locked = 'Leave the locked file as it is: acceptance-lock version 1 locks it.';
  const MB = 1 << 20;
  const body = 'a.b(c);d&&e||f(g)/h.i>j;k=(l|m);'.repeat(Math.ceil(MB / 33));
  const heredoc = codex('Bash', { command: `cat > src/min.js <<'EOF'\n${body}\nEOF` },
    'implementer');
  assert.equal(guard(heredoc), null);
  // The body of an unquoted end is read, and took 25 times as long as this one.
  const read = codex('Bash', { command: `cat > src/min.js <<EOF\n${body}\nEOF` }, 'implementer');
  const [unquoted, quoted] = leastTimes([() => guard(read), () => guard(heredoc)]);
  assert.ok(quoted < unquoted / 4, `${quoted} ms, ${unquoted} ms for an unquoted end`);
  for (const command of [`cat > notes.md <<'EOF'\nrm ${CHECK_PATH}\nEOF`,
    `cat > notes.md <<"EOF"\nrm ${CHECK_PATH}\nEOF`,
    `cat > notes.md <<\\EOF\nrm ${CHECK_PATH}\nEOF`,
    `cat > notes.md <<-'EOF'\n\trm ${CHECK_PATH}\n\tEOF`,
    `cat > notes.md <<\\E\\OF\nrm ${CHECK_PATH}\nEOF`, `cat > notes.md <<"E"'OF'\nx\nEOF`]) {
    assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
  }
  for (const command of [`bash <<'EOF'\nrm ${CHECK_PATH}\nEOF`,
    `cat <<'EOF' | sh\nrm ${CHECK_PATH}\nEOF`, `echo "<<'X'"\nrm ${CHECK_PATH}\nX`,
    `# <<'X'\nrm ${CHECK_PATH}\nX`, `cat > a <<'X'\nrm ${CHECK_PATH}`,
    `cat > a <<EOF\n$(rm ${CHECK_PATH})\nEOF`, `cat > a <<'EOF'\nx\nEOF\nrm ${CHECK_PATH}`,
    `cat <<<'x' > a\nrm ${CHECK_PATH}`,
    // A quote or a backslash at the end of a line goes on to the next line.
    `echo "\n<<'X'"\nrm ${CHECK_PATH}\nX`, `echo '\n<<"X"'\nrm ${CHECK_PATH}\nX`,
    `echo a \\\n<<'X'\nrm ${CHECK_PATH}\nX`, `echo "\ncat > a <<'X'"\nrm ${CHECK_PATH}\nX`,
    `echo '\ncat > a <<"X"'\nrm ${CHECK_PATH}\nX`, `echo a \\\ncat > a <<'X'\nrm ${CHECK_PATH}\nX`,
    `cat > a <<'X' "b\nc"\nrm ${CHECK_PATH}\nX`, `cat "$(cat "<<'X'")"\nrm ${CHECK_PATH}\nX`,
    `cat $'\\'<<"X"' > a\nrm ${CHECK_PATH}\nX`,
    // The shell ends a body at its end word after quote removal: EOF for <<\E\OF.
    `cat > a <<\\E\\OF\nEOF\nrm ${CHECK_PATH}\nE\\OF`,
    `cat > a <<"E"'OF'\nEOF\nrm ${CHECK_PATH}\nE"OF`,
    `cat > a <<E"OF"\nEOF\nrm ${CHECK_PATH}\nE"OF"`,
    // In $(( ... )), << is a shift; a variable setting can make cat another program.
    `echo $((true<<2)); cat <<'EOF' >/dev/null\n2\nrm -f ${CHECK_PATH}\nEOF`,
    `((x = 1<<2)); cat <<'EOF' >/dev/null\n2\nrm -f ${CHECK_PATH}\nEOF`,
    `PATH=/tmp/e cat <<'EOF'\nrm ${CHECK_PATH}\nEOF`, `X=1 tee a <<'EOF'\nrm ${CHECK_PATH}\nEOF`,
    `X=1 command cat <<'EOF' > notes.md && echo done\nrm ${CHECK_PATH}\nEOF`]) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  for (const runner of ['. /dev/stdin', 'source /dev/stdin', 'exec bash', 'env sh', 'command bash',
    'busybox sh', '/bin/sh -s', 'eval "$(cat)"', 'python', 'python3', 'python3.12 -',
    '/usr/bin/python3', 'node', 'perl', 'ruby', 'php', 'osascript', 'awk -f -', 'tclsh', 'lua',
    'deno run -', 'xargs -I{} sh -c {}']) {
    const command = `${runner} <<'EOF'\nrm ${CHECK_PATH}\nEOF`;
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  // Any command other than cat or tee keeps the body: a shell by any name, a command that
  // starts a shell, and a program that runs the commands of its input.
  for (const runner of ["bash<<'EOF'", `"bash" <<'EOF'`, "b\\ash <<'EOF'", "$SHELL <<'EOF'",
    `"$SHELL" -s <<'EOF'`, "$0 <<'EOF'", "bash-5.2 <<'EOF'", "ash <<'EOF'", "csh <<'EOF'",
    "tcsh <<'EOF'", "pwsh <<'EOF'", "sudo -s <<'EOF'", "su - x <<'EOF'",
    "ssh localhost <<'EOF'", "script -q /dev/null <<'EOF'", "at now <<'EOF'", "expect <<'EOF'",
    "ex -s f <<'EOF'", "xargs tee <<'EOF'", "cat <<'EOF' 2>&1 | sh", "cat <<'EOF' > >(sh)"]) {
    const command = `${runner}\nrm ${CHECK_PATH}\nEOF`;
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  // A function named cat or tee runs the body.
  for (const runner of ["cat(){ sh; }; cat <<'EOF'", "function cat { sh; }; cat <<'EOF'",
    "cat () { sh; }\ncat <<'EOF'", "tee() { sh; }; tee a <<'EOF'",
    "function tee() { sh; }\ntee a <<'EOF'"]) {
    const command = `${runner}\nrm ${CHECK_PATH}\nEOF`;
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  // Another command of the call runs the file that cat or tee writes.
  for (const command of [`cat <<'EOF' > x.sh && sh x.sh\nrm ${CHECK_PATH}\nEOF`,
    `cat <<'EOF' > x.sh; . ./x.sh\nrm ${CHECK_PATH}\nEOF`,
    `cat > x.sh <<'EOF'\nrm ${CHECK_PATH}\nEOF\nsource x.sh`,
    `tee x.sh <<'EOF'\nrm ${CHECK_PATH}\nEOF\n"bash" x.sh`,
    `cat > x.sh <<'EOF'\nrm ${CHECK_PATH}\nEOF\nchmod +x x.sh && ./x.sh`,
    `cat > x.sh <<'EOF'\nrm ${CHECK_PATH}\nEOF\nenv $SHELL x.sh`]) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  // Any other command of the call than echo, ls, mkdir, true, or a cat or tee that reads,
  // could run the file that cat writes.
  for (const after of ['env PATH=. x', 'PATH=.:$PATH x', 'command x', 'exec x', 'nohup x',
    'timeout 5 x', 'make -f x', 'xargs -a x rm', 'xargs rm < x', 'parallel < x', 'sudo -s < x',
    'at -f x now', 'crontab x', 'expect x', 'watch x', 'find . -name x -exec {} \\;']) {
    const command = `cat > x <<'EOF'\nrm ${CHECK_PATH}\nEOF\n${after}`;
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  for (const command of [`sqlite3 db <<'EOF'\n.shell rm ${CHECK_PATH}\nEOF`,
    `make -f - <<'EOF'\nall:\n\trm ${CHECK_PATH}\nEOF`]) {
    firstLine(guard(codex('Bash', { command }, 'implementer')), locked);
  }
  for (const command of [`cat > run.sh <<'EOF'\nrm ${CHECK_PATH}\nEOF`,
    `tee -a notes.md > /dev/null <<'EOF'\nrm ${CHECK_PATH}\nEOF`,
    `command cat <<'EOF' > notes.md && echo done\nrm ${CHECK_PATH}\nEOF`,
    `cat > notes.md <<'EOF' 2>&1 && ls &>/dev/null\nrm ${CHECK_PATH}\nEOF`,
    `cat > app.py <<'EOF'\nrm ${CHECK_PATH}\nEOF`,
    `mkdir -p docs && cat > docs/a.md <<'EOF'\nrm ${CHECK_PATH}\nEOF`]) {
    assert.equal(guard(codex('Bash', { command }, 'implementer')), null, command);
  }
});

test('a disk that ignores case reads U+017F as s and U+212A as k: the guard does too', () => {
  const reports = require(path.join(HOOKS, 'reports-guard.cjs'));
  const write = (file_path) => reports.decide({ kind: 'write', args: { file_path }, env: RUN,
    cwd: WORK });
  // .reportſ is .reports, .jſon is .json and .json.locK is .json.lock on such a disk.
  for (const file of ['.reports/end.json', '.reportſ/end.json', '.REPORTſ/end.json',
    '.reports/end.jſon', '.reports/end.JSON', '.reports/end.json.locK',
    '/w/.reportſ/sub/starts.jſon.locK', '=.reportſ/end.json']) {
    assert.equal(write(file), reports.WRITE_REASON, file);
    assert.equal(guard(claude('Write', { file_path: file, content: '{}' }, 'implementer')),
      reports.WRITE_REASON, file);
  }
  const shell = (command) => reports.decide({ kind: 'shell', args: { command }, env: RUN });
  for (const command of ['rm .reportſ/end.json', 'rm -r x/.REPORTſ']) {
    assert.ok(shell(command).startsWith(SHELL_START), command);
  }
  for (const command of ['cat ".reportſ"', 'cd x/.REPORTſ']) {
    assert.equal(shell(command), null, command);
  }
  // Near misses stay open: another letter, and the folder without its slash.
  for (const file of ['.reportſ', '.reportz/end.json', '.reports/end.jsonſ',
    '.reports/end.jsok', '.reports/end.lock']) {
    assert.equal(write(file), null, file);
  }
});

test('a call nested 3,000 levels deep is decided like any other call, and denied when it hides a .reports JSON path, on each of the three entry files; a throw of decide blocks the call', () => {
  const home = harnessHome();
  const env = { ...process.env, QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: home };
  // run starts the real adapter as a process, and kills it after HANG_MS.
  const run = (runtime, input) => {
    const ran = spawnHook(
      path.join(home, 'hooks', `reports-guard-${runtime}.cjs`), { input, env, cwd: WORK,
        encoding: 'utf8', timeout: HANG_MS, killSignal: 'SIGKILL', maxBuffer: 1 << 24 });
    assert.equal(ran.error, undefined, `${runtime}: ${ran.error}`);
    return { status: ran.status, out: ran.stdout === '' ? null : JSON.parse(ran.stdout),
      err: ran.stderr };
  };
  const nested = (leaf) => `${'['.repeat(3000)}${JSON.stringify(leaf)}${']'.repeat(3000)}`;
  // The input of each runtime for a write whose argument edits is the text at the bottom.
  const calls = {
    gemini: (leaf) => `{"tool_name":"write_file","tool_input":{"file_path":"a.md","edits":${nested(leaf)}}}`,
    cursor: (leaf) => `{"hook_event_name":"preToolUse","tool_name":"Write","tool_input":{"file_path":"a.md","edits":${nested(leaf)}}}`,
    copilot: (leaf) => `{"toolName":"edit","toolArgs":${JSON.stringify(`{"path":"a.md","edits":${nested(leaf)}}`)}}`,
  };
  const denied = (runtime, out) => (runtime === 'gemini' ? out.decision === 'deny'
    : runtime === 'cursor' ? out.permission === 'deny' : out.permissionDecision === 'deny');
  for (const runtime of ['gemini', 'cursor', 'copilot']) {
    // A .reports/end.json at the bottom is found, and the call is refused.
    const hit = run(runtime, calls[runtime]('/w/.reports/end.json'));
    assert.ok(hit.out && denied(runtime, hit.out), `${runtime}: ${JSON.stringify(hit)}`.slice(0, 300));
    assert.equal(hit.status, runtime === 'cursor' ? 2 : 0, runtime);
    // A text with no such path passes.
    const miss = run(runtime, calls[runtime]('/w/notes.md'));
    assert.equal(miss.status, 0, `${runtime}: ${miss.err.slice(0, 200)}`);
    assert.ok(miss.out === null || !denied(runtime, miss.out), runtime);
  }
  // A decide that throws denies the call in a run, with exit 2 on Cursor, and passes outside one.
  const hooks = path.join(home, 'hooks', 'reports-guard.cjs');
  const text = fs.readFileSync(hooks, 'utf8');
  assert.ok(text.includes('function decide('));
  fs.writeFileSync(hooks, text.replace('function decide(',
    "function decide() { throw new Error('boom'); }\nfunction unused("));
  const inputs = {
    gemini: '{"tool_name":"run_shell_command","tool_input":{"command":"ls"}}',
    cursor: '{"hook_event_name":"beforeShellExecution","command":"ls"}',
    copilot: '{"toolName":"bash","toolArgs":"{\\"command\\":\\"ls\\"}"}',
  };
  for (const runtime of ['gemini', 'cursor', 'copilot']) {
    const thrown = run(runtime, inputs[runtime]);
    assert.ok(thrown.out && denied(runtime, thrown.out), runtime);
    const reason = thrown.out.reason || thrown.out.agent_message || thrown.out.permissionDecisionReason;
    firstLine(reason, 'Send a smaller call: the guard failed on this call and blocks it.');
    assert.match(reason, /\nThe guard of \.reports\/ stopped on this call: Error: boom$/, runtime);
    assert.equal(thrown.status, runtime === 'cursor' ? 2 : 0, runtime);
  }
  delete env.QORY_RUN_ID;
  assert.equal(run('gemini', inputs.gemini).status, 0);
  assert.deepEqual(run('gemini', inputs.gemini).out, {});
  // reportsJson returns false for a value that is no string.
  const { reportsJson } = require(path.join(HOOKS, 'reports-guard.cjs'));
  for (const value of [undefined, null, 5, {}, ['.reports/end.json'], true]) {
    assert.equal(reportsJson(value), false, String(value));
  }
});

test('the first word of a command is read only as a file of the size of checks.cjs', async () => {
  const net = require('node:net');
  const reports = require(path.join(HOOKS, 'reports-guard.cjs'));
  const home = harnessHome();
  const env = { ...process.env, QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: home };
  const dir = next('first');
  fs.mkdirSync(dir);
  const fifo = path.join(dir, 'pipe');
  childProcess.execFileSync('mkfifo', [fifo]);
  const socket = path.join(dir, 's.sock');
  // The path of a unix socket has at most 103 characters, so it is bound by its name from its
  // folder, in the same turn.
  const server = net.createServer();
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    server.listen('s.sock');
  } finally {
    process.chdir(cwd);
  }
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    // The real hook, killed after HANG_MS: a read of a pipe, a socket or /dev/zero never ends,
    // so a hook that reads one is killed, however busy the runner is.
    const hook = (command) => {
      const ran = spawnHook(
        path.join(home, 'hooks', 'reports-guard-gemini.cjs'), { cwd: WORK, env,
          input: JSON.stringify({ tool_name: 'run_shell_command', tool_input: { command } }),
          encoding: 'utf8', timeout: HANG_MS, killSignal: 'SIGKILL' });
      assert.equal(ran.error, undefined, `${command}: ${ran.error}`);
      return JSON.parse(ran.stdout);
    };
    // The deny cuts a word of over 60 characters to 59 and an ellipsis, as short does.
    const shortWord = (raw) => (raw.length > 60 ? `${raw.slice(0, 59)}\u2026` : raw);
    for (const word of ['/dev/zero', '/dev/urandom', fifo, socket]) {
      for (const command of [`${word} x`, `node ${word}`, `"${word}" 2>&1`]) {
        const out = hook(command);
        assert.equal(out.decision, 'deny', command);
        firstLine(out.reason, 'Start the command with a program or a script, not a device');
        assert.ok(out.reason.split('\n')[1].includes(shortWord(word)), command);
      }
    }
    // A file, a folder and a path that is not there pass.
    for (const word of [process.execPath, dir, path.join(dir, 'missing'), '/dev/null/x']) {
      assert.deepEqual(hook(`${word} x`), {}, word);
    }
  } finally {
    server.close();
  }
  // A file of 600 MB, which no run of checks.cjs equals, is not read, and the command passes.
  const big = path.join(dir, 'big');
  fs.writeFileSync(big, '');
  fs.truncateSync(big, 600 * (1 << 20));
  fs.chmodSync(big, 0o755);
  const { readFileSync, readSync } = fs;
  const reads = [];
  fs.readFileSync = (file, ...rest) => {
    reads.push(String(file));
    return readFileSync(file, ...rest);
  };
  fs.readSync = (fd, ...rest) => {
    reads.push(`fd ${fd}`);
    return readSync(fd, ...rest);
  };
  try {
    const run = { kind: 'shell', env, script: path.join(home, 'hooks', 'reports-guard-gemini.cjs'),
      cwd: WORK };
    assert.equal(reports.decide({ ...run, args: { command: `${big} x` } }), null);
    assert.deepEqual(reads, []);
    // A copy of checks.cjs with the bytes of the original runs, and a copy with one byte changed
    // does not, at the same size.
    const checks = path.join(MODULES, 'core', 'skills', 'running-a-workflow', 'checks.cjs');
    const text = fs.readFileSync(checks);
    reads.length = 0;
    fs.writeFileSync(path.join(dir, 'same.cjs'), text);
    const changed = Buffer.from(text);
    changed[changed.length - 2] ^= 1;
    fs.writeFileSync(path.join(dir, 'changed.cjs'), changed);
    const report = (file) => reports.decide({ ...run,
      args: { command: `${file} report a .reports/a-1.md` } });
    assert.equal(report(path.join(dir, 'same.cjs')), null);
    assert.equal(report(path.join(dir, 'changed.cjs')),
      reportsGuard.shellOpaqueReason('changed.cjs'));
  } finally {
    fs.readFileSync = readFileSync;
    fs.readSync = readSync;
  }
});

// adapterCall returns the script, the stdin and the environment that start the real adapter of
// runtime (gemini, cursor or copilot) from harness home on a write or shell call in cwd.
function adapterCall(home, runtime, kind, args, cwd, extraEnv) {
  const shell = kind === 'shell';
  const input = {
    gemini: { tool_name: shell ? 'run_shell_command' : 'write_file', tool_input: shell
      ? { command: args } : args, cwd },
    cursor: shell ? { hook_event_name: 'beforeShellExecution', command: args, cwd }
      : { hook_event_name: 'preToolUse', tool_name: 'Write', tool_input: args, cwd },
    copilot: { toolName: shell ? 'bash' : 'edit', cwd, toolArgs: typeof args === 'string' && !shell
      ? args : JSON.stringify(shell ? { command: args } : args) },
  }[runtime];
  const env = { ...process.env, QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: home, ...extraEnv };
  return { runtime, file: path.join(home, 'hooks', `reports-guard-${runtime}.cjs`),
    input: JSON.stringify(input), env };
}

// adapterResult reads the output of an adapter that ended after ms, or the kill of one that ran
// past its limit.
function adapterResult(call, ran, ms) {
  if (ran.error !== undefined) return { denied: false, ms, killed: true, reason: '' };
  const out = ran.stdout === '' ? {} : JSON.parse(ran.stdout);
  const reason = out.reason || out.agent_message || out.permissionDecisionReason || '';
  return { denied: call.runtime === 'cursor' ? ran.status === 2 : reason !== '', ms,
    killed: false, reason };
}

// adapter starts that adapter and kills it after limit ms. It returns whether the call is
// denied, how many ms the adapter took, and whether it was killed.
function adapter(home, runtime, kind, args, cwd, limit = HANG_MS, extraEnv = {}) {
  const call = adapterCall(home, runtime, kind, args, cwd, extraEnv);
  const begun = process.hrtime.bigint();
  const ran = spawnHook(call.file, { input: call.input,
    env: call.env, cwd: WORK, encoding: 'utf8', timeout: limit, killSignal: 'SIGKILL',
    maxBuffer: 1 << 24 });
  return adapterResult(call, ran, Number(process.hrtime.bigint() - begun) / 1e6);
}

// waiting registers a check that mostly waits for a clock of the guard (1.5 s or 8 s).
// The registered checks run together in the last check of the file, so that their waits
// overlap. They block this process for no long work, because the times they assert run in it.
const waited = [];
const waiting = (name, fn) => waited.push([name, fn]);

// POOL is the number of child processes that a check starts at once: a few, so that a small
// runner is not overloaded and the checks of times keep their margins.
const POOL = Math.max(1, Math.min(4, os.availableParallelism()));

// pooled runs the async functions of jobs, at most size at a time, and returns their results
// in order. It waits for all of them, then throws the first failure.
async function pooled(jobs, size = POOL) {
  const results = new Array(jobs.length);
  const failures = [];
  let at = 0;
  const worker = async () => {
    while (at < jobs.length) {
      const mine = at;
      at += 1;
      try {
        results[mine] = await jobs[mine]();
      } catch (error) {
        failures.push(error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, worker));
  if (failures.length > 0) throw failures[0];
  return results;
}

test('a patch header between U+0085, U+2028 or other white space of Codex is read as a header', () => {
  const reports = require(path.join(HOOKS, 'reports-guard.cjs'));
  const write = (args) => reports.decide({ kind: 'write', args, env: RUN });
  for (const space of ['\u0085', ' ', ' ', '\v', '\f', '\r', ' ', '　']) {
    const text = `${space}*** Delete File: art/.reports/x.json${space}`;
    assert.equal(write(text), reports.WRITE_REASON, JSON.stringify(text));
    // Only a line break ends the line before the header.
    if (/[\v\f\r\u0085\u2028\u2029]/.test(space)) {
      assert.equal(write(`*** Begin Patch${space}*** Delete File: art/.reports/x.json${space}+x`),
        reports.WRITE_REASON, JSON.stringify(text));
    }
  }
  // A header line of 250,000 white space characters is read in under 1 second.
  const begun = process.hrtime.bigint();
  assert.equal(write(`*** Add File: ${'\u0085'.repeat(250000)}x`), null);
  assert.ok(Number(process.hrtime.bigint() - begun) / 1e6 < 1000);
});

test('the first word is opened without blocking and read by its type on the open file', () => {
  const home = harnessHome();
  const dir = next('race');
  fs.mkdirSync(dir);
  const fifo = path.join(dir, 'pipe');
  childProcess.execFileSync('mkfifo', [fifo]);
  const checks = path.join(MODULES, 'core', 'skills', 'running-a-workflow', 'checks.cjs');
  const copy = path.join(dir, 'same.cjs');
  fs.copyFileSync(checks, copy);
  // The child makes the stat of the path say "a file of the size of checks.cjs" for the FIFO, as
  // when another process renames a FIFO over the path after the stat. A blocking open waits for
  // a writer for ever, so the child is killed after 5 s.
  const source = `
    const fs = require('node:fs');
    const [hooks, fifo, copy, checks] = process.argv.slice(1);
    const reports = require(hooks + '/reports-guard.cjs');
    const stat = fs.statSync;
    fs.statSync = (file, ...rest) => stat(file === fifo ? checks : file, ...rest);
    const open = fs.openSync;
    const flags = [];
    let fifoFd = -1;
    fs.openSync = (file, mode, ...rest) => {
      flags.push([file, mode]);
      const fd = open(file, mode, ...rest);
      if (file === fifo) fifoFd = fd;
      return fd;
    };
    const close = fs.closeSync;
    fs.closeSync = (fd) => {
      if (fd === fifoFd) fifoFd = -1;
      return close(fd);
    };
    const read = fs.readSync;
    let reads = 0;
    fs.readSync = (fd, ...args) => {
      if (fd === fifoFd) reads += 1;
      return read(fd, ...args);
    };
    const env = { QORY_RUN_ID: 'run-1' };
    const script = hooks + '/reports-guard-gemini.cjs';
    const run = (file) => reports.runsChecks(file + ' report a .reports/a-1.md', env, script);
    console.log(JSON.stringify([run(fifo), run(copy), flags.filter(([file]) => file === fifo || file === copy)
      .map(([file, mode]) => [file === fifo ? 'fifo' : 'copy', (mode & fs.constants.O_NONBLOCK) !== 0]), reads]));
  `;
  const begun = process.hrtime.bigint();
  const ran = childProcess.spawnSync(process.execPath,
    ['-e', source, path.join(home, 'hooks'), fifo, copy, checks],
    { encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL' });
  const ms = Number(process.hrtime.bigint() - begun) / 1e6;
  assert.equal(ran.error, undefined, `the open blocked: ${ran.error} after ${ms} ms`);
  assert.equal(ran.status, 0, ran.stderr);
  // The FIFO is no checks.cjs and is not read, a copy with the bytes is one, and each open has
  // O_NONBLOCK.
  assert.deepEqual(JSON.parse(ran.stdout), [false, true, [['fifo', true], ['copy', true]], 0]);
});

// ---- The report of a hook's agent -----------------------------------------------------------

// hookSetup makes a harness home whose inputs.json has qory.hook_session.report, and a folder
// for the report outside WORK. It returns the env of the session, the report path and the folder.
// report overrides the member of inputs.json; a string value is written as it is.
function hookSetup(report) {
  const home = next('hook-home');
  const reports = next('hook-reports');
  fs.mkdirSync(home);
  fs.mkdirSync(reports);
  const file = path.join(reports, 'report.json');
  const inputs = { qory: { hook_session: { report: report === undefined ? file : report } } };
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify(inputs));
  return { env: { ...RUN, QORY_HARNESS_HOME: home }, file, reports, home };
}

const write = (file) => claude('Write', { file_path: file, content: '{}' });

// patchOf returns the input of apply_patch for the text, and add the text of a patch that adds
// file with the lines.
const patchOf = (command) => codex('apply_patch', { command });
const add = (file, lines = ['+{}']) => ['*** Begin Patch', `*** Add File: ${file}`, ...lines,
  '*** End Patch', ''].join('\n');

test('inputs.json that is no regular file, or has no qory.hook_session, allows no write', () => {
  const one = hookSetup();
  const real = path.join(one.home, 'real.json');
  fs.renameSync(path.join(one.home, 'inputs.json'), real);
  fs.symlinkSync(real, path.join(one.home, 'inputs.json'));
  firstLine(guard(write(one.file), one.env), 'Start an agent to change');
  const two = hookSetup();
  fs.writeFileSync(path.join(two.home, 'inputs.json'), JSON.stringify({ qory: { start: 1 } }));
  firstLine(guard(write(two.file), two.env), 'Start an agent to change');
  fs.writeFileSync(path.join(two.home, 'inputs.json'), 'not json');
  firstLine(guard(write(two.file), two.env), 'Start an agent to change');
  // qory writes no member review, so one gives no right.
  fs.writeFileSync(path.join(two.home, 'inputs.json'),
    JSON.stringify({ qory: { review: { report: two.file } } }));
  firstLine(guard(write(two.file), two.env), 'Start an agent to change');
  // A relative harness home is ignored, as end-gate.cjs ignores it.
  const three = hookSetup();
  const relative = path.relative(process.cwd(), three.home);
  firstLine(guard(write(three.file), { ...three.env, QORY_HARNESS_HOME: relative }),
    'Start an agent to change');
});

test('a report path in the harness home is allowed when the home is outside the working folder', () => {
  // The home that hookSetup makes lies outside WORK, so the guard of the harness home, which
  // covers a home below the working folder only, does not apply.
  const { env, home } = hookSetup();
  const inside = path.join(home, 'review', 'report.json');
  fs.mkdirSync(path.dirname(inside), { recursive: true });
  fs.writeFileSync(path.join(home, 'inputs.json'),
    JSON.stringify({ qory: { hook_session: { report: inside } } }));
  assert.equal(guard(write(inside), env), null);
  assert.equal(guard(patchOf(add(inside)), env), null);
  // The same file is denied when the home lies below the working folder.
  const below = path.join(WORK, '.qory', 'home-below');
  fs.mkdirSync(path.join(below, 'review'), { recursive: true });
  const target = path.join(below, 'review', 'report.json');
  fs.writeFileSync(path.join(below, 'inputs.json'),
    JSON.stringify({ qory: { hook_session: { report: target } } }));
  const reason = guard(write(target), { ...RUN, QORY_HARNESS_HOME: below });
  assert.ok(reason.startsWith('Leave the composed harness as it is'), reason);
});

test('the report path never overrides the guard of .qory/build/, the lock or the harness home', () => {
  for (const sub of [path.join('.qory', 'build', 'x.json'), CHECK_PATH]) {
    const bad = hookSetup(path.join(WORK, sub));
    const reason = guard(write(path.join(WORK, sub)), bad.env);
    assert.equal(typeof reason, 'string', sub);
    assert.ok(!reason.startsWith('Start an agent to change'), reason);
  }
  const home = path.join(WORK, '.qory', 'home');
  fs.mkdirSync(home, { recursive: true });
  const inside = path.join(home, 'report.json');
  fs.writeFileSync(path.join(home, 'inputs.json'),
    JSON.stringify({ qory: { hook_session: { report: inside } } }));
  const reason = guard(write(inside), { ...RUN, QORY_HARNESS_HOME: home });
  assert.ok(reason.startsWith('Leave the composed harness as it is'), reason);
});

// ---- A review session -----------------------------------------------------------------------

// The roles of the composed Codex home of a review session, as qory writes them.
const SESSION_ROLES = ['code-reviewer', 'spec-reviewer', 'test-reviewer'];

// sessionSetup makes a harness home whose inputs.json has qory.review_session.reports, with a
// Codex role file for each of SESSION_ROLES, a report folder and an artifact folder of the
// run, both outside WORK. qory, when set, returns the member qory of inputs.json from the
// report folder. call(input, env) decides input in WORK with that artifact folder, in the
// review session unless env is set, on Codex for a Codex input and on Claude Code otherwise.
function sessionSetup(qory) {
  const home = next('session-home');
  const reports = next('session-reports');
  const runFolder = next('session-artifacts');
  for (const dir of [home, reports, runFolder]) fs.mkdirSync(dir);
  fs.mkdirSync(path.join(home, 'codex', 'agents'), { recursive: true });
  for (const role of SESSION_ROLES) {
    fs.writeFileSync(path.join(home, 'codex', 'agents', `${role}.toml`), `name = "${role}"\n`);
  }
  const inputs = { qory: qory ? qory(reports) : { review_session: { reports } } };
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify(inputs));
  const session = { ...RUN, QORY_HARNESS_HOME: home };
  const call = (input, env = session) => decide({ input, env, locked, root: WORK, runFolder,
    script: SESSION_SCRIPT, runtime: input.turn_id ? 'codex' : 'claude' });
  return { env: session, home, reports, runFolder, call };
}

// A script of the hooks of a harness home whose checks.cjs is the one of this repository.
const SESSION_SCRIPT = path.join(MODULES, '..', 'hooks', 'tool-guard-claude.cjs');
const SESSION_CHECKS = path.join(MODULES, 'core', 'skills', 'running-a-workflow', 'checks.cjs');
// The reviewer agent on Claude Code, an agent of the harness's plugin.
const REVIEWER = 'harness:code-reviewer';

// writeAs returns the Write of file by an agent of type on Claude Code.
const writeAs = (file, type) => claude('Write', { file_path: file, content: '{}' }, type);
// bashAs returns the shell command by an agent of type on Claude Code, from cwd.
const bashAs = (command, type, cwd = WORK) => ({ ...claude('Bash', { command }, type), cwd });

test('the session runs panel and findings round with the earlier findings of the inputs ' +
  'folder, and a reviewer reads them and the copy of the change', () => {
  const commitFolder = next('session-commit');
  const { home, reports, call } = sessionSetup((folder) => ({ review_session: {
    reports: folder, commit_folder: commitFolder } }));
  const previous = path.join(home, 'review-session', 'open-findings.json');
  for (const command of [
    `node ${SESSION_CHECKS} panel --names a,b --files changed.txt --previous ${previous}`,
    `node ${SESSION_CHECKS} findings round ${reports} --reviewers a --suite s.json ` +
      `--previous ${previous}`]) {
    assert.equal(call(bashAs(command)), null, command);
  }
  for (const command of [`cat ${previous}`, `grep -rn export ${commitFolder}/src`,
    `head -20 ${commitFolder}/src/orders.cjs`]) {
    assert.equal(call(bashAs(command, REVIEWER)), null, command);
  }
});

test('reportName reads harness:<name> on Claude Code and a role of the home on Codex', () => {
  const reportName = (type, runtime, home) => guardModule.reportName(type, adapterOf(runtime),
    home);
  const { home } = sessionSetup();
  fs.mkdirSync(path.join(home, 'codex', 'agents', 'dir-reviewer.toml'));
  assert.equal(reportName(REVIEWER, 'claude', home), 'code-reviewer');
  assert.equal(reportName('code-reviewer', 'codex', home), 'code-reviewer');
  assert.equal(reportName(`harness:${'a'.repeat(64)}`, 'claude', home), 'a'.repeat(64));
  for (const [type, runtime] of [['code-reviewer', 'claude'], ['evil:code-reviewer', 'claude'],
    ['a/b:test-reviewer', 'claude'], [REVIEWER, 'codex'], ['evil:code-reviewer', 'codex'],
    ['a/b:test-reviewer', 'codex'], ['data-reviewer', 'codex'], ['dir-reviewer', 'codex'],
    [REVIEWER, 'gemini'], [REVIEWER, undefined], [`harness:${'a'.repeat(65)}`, 'claude'],
    ['harness:Code', 'claude'], ['harness:a.b', 'claude'], ['harness:', 'claude'],
    [undefined, 'claude'], [7, 'codex']]) {
    assert.equal(reportName(type, runtime, home), null, `${type} on ${runtime}`);
  }
  // On Codex with no absolute harness home there is no role.
  assert.equal(reportName('code-reviewer', 'codex', undefined), null);
  assert.equal(reportName('code-reviewer', 'codex', 'home'), null);
});

// The path of a log call comes from a log: in single quotes, no character of it is a command.
test('a session of fix-failed-checks writes the logs, the explorer reads them, and a path of a ' +
  'log runs no command', () => {
  const fix = sessionSetup(() => ({ workflow: { name: 'fix-failed-checks' } }));
  assert.equal(fix.call(bashAs(`node ${SESSION_CHECKS} logs`)), null);
  // The session reads the repair before it commits it.
  assert.equal(fix.call(bashAs('git diff HEAD')), null);
  const log = path.join(fix.runFolder, '.reports/failed-checks/1.log');
  for (const type of [undefined, 'harness:code-explorer']) {
    assert.equal(fix.call(claude('Read', { file_path: log }, type)), null);
    assert.equal(fix.call(claude('Grep', { pattern: 'failed', path: log }, type)), null);
  }
  const targeted = (file) => bashAs(`node ${SESSION_CHECKS} run targeted ${file} --inputs ` +
    path.join(fix.home, 'in', 'inputs.json'));
  for (const file of ["'tests/list.test.js'", "'tests/a b.test.js'", "'tests/$(id).test.js'"]) {
    assert.equal(fix.call(targeted(file)), null, file);
  }
});

// The commands that the skills of a review session run from the checks script, and the verbs
// of the artifact folder.
test('the checks script runs each verb of a review session there', () => {
  const review = sessionSetup();
  const inHome = path.join(review.home, 'in', 'inputs.json');
  const folder = review.runFolder;
  const verbs = ['resume', 'matrix --version 1',
    `check verification ${folder}/verification.json`, `check questions ${folder}/questions.json`,
    'files', `check walkthrough ${folder}/walkthrough.md`, 'look-at', 'evidence',
    `pictures --inputs ${inHome}`, 'left-out', 'notes walkthrough-writer',
    'starts run-1 verify-implementation-1-walkthrough-reviewer 3',
    `findings round ${review.reports} --reviewers tamper-reviewer,verification-reviewer`,
    'notes tamper-reviewer', 'starts run-1 verify-implementation-1-tamper-reviewer 3',
    `notes code-reviewer --files ${review.reports}/changed-files.txt`,
    `panel --names code-reviewer,test-reviewer --files ${review.reports}/changed-files.txt`,
    `notes code-reviewer --files ${folder}/.notes/code-reviewer-files.txt`,
    // review-implementation lists the screen files of the change, with the input file of the home.
    `screens --inputs ${inHome} --files ${review.reports}/changed-files.txt`,
    `screens --inputs ${path.join(next('session-in'), 'in', 'inputs.json')} --files ` +
      `${review.reports}/changed-files.txt`,
    // It writes the whole list of the screen files to a file of the notes folder.
    `screens --inputs ${inHome} --files ${review.reports}/changed-files.txt --list ` +
      `${folder}/.notes/screen-files.txt`];
  for (const verb of verbs) {
    assert.equal(review.call(bashAs(`node ${SESSION_CHECKS} ${verb}`)), null, verb);
  }
  // The writer of the walkthrough writes its two files in the artifact folder.
  for (const file of ['walkthrough.md', 'look-at.json']) {
    assert.equal(review.call(writeAs(path.join(folder, file), 'walkthrough-writer')), null);
  }
  // files runs from the artifact folder, as matrix does.
  assert.equal(review.call(bashAs(`node ${SESSION_CHECKS} files`, undefined, folder)), null);
  // acceptance-reviewer reads that list.
  assert.equal(review.call(claude('Read', { file_path: `${folder}/.notes/screen-files.txt` },
    'harness:acceptance-reviewer')), null);
  // verification-reviewer reads the demo evidence and the pictures of the checks in the pulled
  // artifact folder.
  for (const file of ['demo-evidence/scenario-1/v1/scenario-1.json',
    'screenshot/checks/v1/ac-4-1.png']) {
    assert.equal(review.call(claude('Read', { file_path: `${folder}/${file}` },
      'harness:verification-reviewer')), null, file);
  }
  // It reads the changed files of a further repository in its checkout.
  const further = path.join(WORK, '.qory', 'repositories', 'example-org', 'lib-b',
    'runner-settings');
  assert.equal(review.call(claude('Read', { file_path: further }, 'harness:tamper-reviewer')),
    null);
});

// review-implementation runs feedback points, and built, go-back and cannot-build with the path of
// the input file, which may lie in the harness home.
test('the checks script runs feedback points, built, go-back and cannot-build of ' +
  'review-implementation in a review session', () => {
  const review = sessionSetup();
  const inHome = path.join(review.home, 'in', 'inputs.json');
  assert.equal(review.call(bashAs(`node ${SESSION_CHECKS} feedback points`)), null);
  assert.equal(review.call(bashAs(`node ${SESSION_CHECKS} built --inputs ${inHome}`)), null);
  assert.equal(review.call(bashAs(`node ${SESSION_CHECKS} go-back --inputs ${inHome}`)), null);
  assert.equal(review.call(bashAs(`node ${SESSION_CHECKS} cannot-build --inputs ${inHome} ` +
    `${review.reports} --reviewers code-reviewer`)), null);
  assert.equal(review.call(bashAs(`node ${SESSION_CHECKS} go-back --inputs ${inHome} ` +
    '--screens .notes/screen-files.txt')), null);
  assert.equal(review.call(bashAs(`node ${SESSION_CHECKS} go-back --inputs ${inHome} ` +
    `${review.reports} --reviewers code-reviewer`)), null);
});

test('in a review session, the main session and other agents keep the rules of a run', () => {
  const { reports, runFolder, call } = sessionSetup();
  const file = path.join(WORK, 'src', 'reply.ts');
  // The main session runs any command and writes in the artifact folder, as in any run.
  for (const command of ['npm test', 'touch f', 'echo x > src/reply.ts', 'rm -rf build']) {
    assert.equal(call(bashAs(command)), null, command);
    assert.equal(call(bashAs(command, 'implementer')), null, command);
  }
  assert.equal(call(write(path.join(runFolder, 'points.json'))), null);
  firstLine(call(write(file)), 'Start an agent to change');
  // It writes its lists and session/points.json in the reports folder, and no report of a
  // reviewer: qory reads each .json file at the top as one.
  for (const name of ['changed-files.txt', 'folder-paths.txt',
    path.join('session', 'points.json')]) {
    assert.equal(call(write(path.join(reports, name))), null, name);
  }
  for (const name of ['code-reviewer.json', 'points.json', 'other.txt',
    path.join('sub', 'points.json'), path.join('session', 'other.json')]) {
    firstLine(call(write(path.join(reports, name))), 'Start an agent to change');
  }
  // Another agent writes in the working folder and elsewhere, as in any run.
  for (const type of ['implementer', 'worker', 'reviewer-notes']) {
    assert.equal(call(writeAs(file, type)), null, type);
    assert.equal(call(codex('apply_patch', patch('src/reply.ts'), type)), null, type);
  }
  // A reviewer agent writes its report.
  assert.equal(call(writeAs(path.join(reports, 'code-reviewer.json'), REVIEWER)), null);
  // The lock still holds for each of them.
  firstLine(call(writeAs(LOCKED, 'implementer')), 'Leave the locked file as it is');
});

test('an agent starts in a review session, not in the background, and other tools run', () => {
  const { call } = sessionSetup();
  for (const [tool, args] of [['Agent', { prompt: 'x', subagent_type: 'code-reviewer' }],
    ['Task', { prompt: 'x' }], ['spawn_agent', { message: 'x' }]]) {
    assert.equal(call(claude(tool, args)), null, tool);
    assert.equal(call(claude(tool, args, 'worker')), null, tool);
  }
  firstLine(call(claude('Agent', { prompt: 'x', run_in_background: true })), 'Start the agent');
  for (const tool of ['WebFetch', 'Read', 'Grep', 'mcp__other__tool']) {
    assert.equal(call(claude(tool, {})), null, tool);
  }
});

// The first line of the deny of another write of an agent whose writes key lists no file.
const REPORT_ONLY = 'Write only your report file, .reports/<your name>-<n>.md, with your file ' +
  'write tool.';

// reportSetup returns sessionSetup of a session of Build with the agent file of a read-only
// agent, code-explorer, whose writes key lists no file, and a Codex role file of it and of a
// writer.
function reportSetup() {
  const setup = sessionSetup(() => ({}));
  const agents = path.join(setup.home, 'modules', 'extra', 'agents');
  fs.mkdirSync(agents, { recursive: true });
  fs.writeFileSync(path.join(agents, 'code-explorer.md'), '---\nname: code-explorer\n' +
    'description: An agent of the tests.\ntools: Read, Grep, Glob, Skill, Write\nwrites: []\n' +
    '---\n\nText.\n');
  for (const name of ['code-explorer', 'questions-writer']) {
    fs.writeFileSync(path.join(setup.home, 'codex', 'agents', `${name}.toml`),
      `name = "${name}"\n`);
  }
  return setup;
}

test('each agent writes its own report file, and the session copies one', () => {
  const { runFolder, call } = reportSetup();
  const reports = path.join(runFolder, '.reports');
  // A reviewer, an agent whose writes key lists no file, and a writer.
  for (const name of ['spec-reviewer', 'code-explorer', 'questions-writer']) {
    const type = `harness:${name}`;
    const file = path.join(reports, `${name}-1.md`);
    const both = (target) => [writeAs(target, type), codex('apply_patch',
      { command: add(target) }, name)];
    for (const input of both(file)) assert.equal(call(input), null, name);
    // A report that exists is written again, also by a relative path, and the next report.
    fs.mkdirSync(reports, { recursive: true });
    fs.writeFileSync(file, 'clean\n');
    for (const input of both(file)) assert.equal(call(input), null, name);
    assert.equal(call({ ...writeAs(`${name}-1.md`, type), cwd: reports }), null, name);
    for (const input of both(path.join(reports, `${name}-12.md`))) {
      assert.equal(call(input), null, name);
    }
    // A path through a .. part.
    assert.equal(typeof call(writeAs(`${runFolder}/.notes/../.reports/${name}-2.md`, type)),
      'string');
  }
  // An agent whose writes key lists no file writes no report with a second link, nor one that
  // is a link.
  const explorer = 'harness:code-explorer';
  const linked = path.join(reports, 'code-explorer-3.md');
  fs.linkSync(path.join(reports, 'code-explorer-1.md'), linked);
  for (const input of [writeAs(linked, explorer), codex('apply_patch', { command: add(linked) },
    'code-explorer')]) {
    assert.equal(typeof call(input), 'string');
  }
  const away = path.join(next('report-away'));
  fs.writeFileSync(away, '');
  fs.symlinkSync(away, path.join(reports, 'code-explorer-4.md'));
  assert.equal(typeof call(writeAs(path.join(reports, 'code-explorer-4.md'), explorer)), 'string');
  // Every other file stays as the rules of the agent's type have it.
  for (const file of [path.join(runFolder, 'notes.md'), path.join(WORK, 'src', 'reply.ts')]) {
    firstLine(call(writeAs(file, 'harness:code-explorer')), REPORT_ONLY);
  }
  firstLine(call(bashAs('touch notes.md', 'harness:code-explorer')),
    'Run only read commands, such as cat or ls, and write your report file with your file ' +
    'write tool.');
  assert.equal(call(writeAs(path.join(runFolder, 'questions.json'), 'harness:questions-writer')),
    null);
  // The main session copies a report that its agent did not write.
  const file = path.join(reports, 'spec-reviewer-5.md');
  const session = (target) => [claude('Write', { file_path: target, content: 'clean\n' }),
    codex('apply_patch', { command: add(target) })];
  for (const input of session(file)) assert.equal(call(input), null);
  // It writes the reports that the skills of a build name for a step with no report of an agent.
  for (const skill of ['running-a-software-workflow', 'workflow-implement-plan']) {
    const text = fs.readFileSync(path.join(MODULES, 'software-factory', 'skills', skill,
      'SKILL.md'), 'utf8').replace(/\s+/g, ' ');
    const [, name] = /Write to `<folder>\/([^`]+)`, with Write or, on Codex, `apply_patch`/.exec(
      text);
    assert.equal(path.dirname(name), '.reports');
    for (const input of session(path.join(runFolder, name))) assert.equal(call(input), null, name);
  }
  // A shell command reaches .reports/ only as the checks script.
  firstLine(call(bashAs(`echo clean > ${file}`, 'harness:spec-reviewer')), SHELL_START);
});

test('an agent edits the report file that it may write, and no other', () => {
  const { runFolder, call } = reportSetup();
  const reports = path.join(runFolder, '.reports');
  fs.mkdirSync(reports);
  const edit = (tool, file, type) => claude(tool, tool === 'NotebookEdit' ? { notebook_path: file }
    : { file_path: file, old_string: 'a', new_string: 'b' }, type);
  for (const tool of ['Edit', 'MultiEdit']) {
    for (const name of ['spec-reviewer', 'code-explorer', 'software-developer']) {
      const type = `harness:${name}`;
      const file = path.join(reports, `${name}-3.md`);
      fs.writeFileSync(file, 'a\n');
      assert.equal(call(edit(tool, file, type)), null, `${tool} ${name}`);
      for (const other of ['shape-reviewer-1.md', 'developer-3.md']) {
        firstLine(call(edit(tool, path.join(reports, other), type)),
          'Write only your own report file');
      }
      firstLine(call(edit(tool, LOCKED, type)), name === 'code-explorer' ? REPORT_ONLY
        : 'Leave the locked file as it is');
      // A report with a second link, one that is a link and a path through a .. part.
      const hard = path.join(reports, `${name}-4.md`);
      const soft = path.join(reports, `${name}-5.md`);
      fs.linkSync(LOCKED, hard);
      fs.symlinkSync(LOCKED, soft);
      for (const link of [hard, soft, `${runFolder}/.notes/../.reports/${name}-3.md`]) {
        assert.equal(typeof call(edit(tool, link, type)), 'string', link);
      }
      fs.unlinkSync(hard);
      fs.unlinkSync(soft);
    }
    firstLine(call(edit(tool, path.join(runFolder, 'notes.md'), 'harness:code-explorer')),
      REPORT_ONLY);
  }
  // A reviewer edits its step report too.
  const step = path.join(runFolder, '.step-reports', 'check-reviewer', `${'a'.repeat(64)}.json`);
  assert.equal(call(edit('Edit', step, 'harness:check-reviewer')), null);
  firstLine(call(edit('Edit', step.replace('check-reviewer', 'plan-reviewer'),
    'harness:check-reviewer')), REPORT_ONLY);
});

test('a read-only search with a quoted pattern passes, whatever text the quotes have', () => {
  // The searches that the guard denied in one run, as it cut each one inside its quotes.
  const file = CHECK_PATH;
  const reports = '.qory/artifacts/.reports';
  const build = '.qory/build/skills';
  const searches = [
    `grep -n -o -E ".{0,300}npm (update|up) .{0,300}" .qory/build/ledger.json ${reports}/planner-1.md`,
    `grep -n -E "\\"(verb|kind|state|paths|exit|tests|skipped|failed|command)\\"" ${reports}/runs/a1.json`,
    `grep -rnE 'replyHours|reply\\.config' ${WORK}/src ${WORK}/scripts ${WORK}/checks -l`,
    `grep -rlE 'replyHours|reply\\.config' ${WORK}/src ${WORK}/checks`,
    `grep -n '"[a-z:0-9-]*": ".*\\(vite\\|eslint\\|demo\\)' ${WORK}/package.json ${file}`,
    `grep -rn -A40 "\\"update\\"\\|'update'\\|name: update" ${build}/npm-packages --include=*`,
    `grep -rlE "left-pad|date-tools|order-list" ${WORK}/src ${WORK}/checks`,
    `grep -nE "✘|✗|Error|WARN|retry" ${reports}/runs/a1-0.log`,
    `grep -rn --include=*.ts --include=*.js --exclude-dir=.qory -E -- ` +
      `"2\\.5\\.[0-9]|page-render|handleReply" ${WORK} ${WORK}/checks`,
    `grep -rn -E -- "test\\.skip|describe\\.skip|E2E_BUILD|E2E_[A-Z_]+" ${WORK}/checks`,
    `grep -a -n -E -- "Test Files|Tests |reply.test" ${reports}/runs/a1-0.log`,
    `grep -rnE '2\\.(4|5)\\.[0-9]+' ${WORK}/src ${WORK}/docs ${WORK}/checks`];
  assert.equal(searches.length, 12);
  // The same class: other text in the quotes, other commands that only read, and more than one.
  const more = [`grep -n 'a; rm b > c' ${file}`, `grep -n "a && rm b >> c" ${file}`,
    `grep -n "run --watch|x$" ${file}`, `grep -n '$(rm x) \`y\`' ${file}`,
    `grep -n "\\$(rm x|y)" ${file}`, `rg -n -e "a|b" -g '*.{ts,js}' -- checks`,
    `grep -rnE "a|b" checks 2>/dev/null | head -20`, `cd checks && grep -nE "a|b" ./*.ts 2>&1`,
    `echo "== a; b =="; cat ${file} | grep -v "a|b" | sort -u | wc -l`,
    `git grep -nE "[a-z]+|b" -- checks`, `git log --oneline --grep="a|b" -- ${file}`,
    `sed -n '/a|b/p; 1,5p' ${file}`, `jq '.a | .b' .qory/build/ledger.json`,
    `find checks -name "*.ts" -o -name 'a;b'`,
    // A $ that starts no expansion, an echo of dashes, and what find -exec, sed and a redirect
    // of another stream read as the denied calls of the next test do.
    `grep -nE "(a|b$)" ${file}`, `grep -n "a$\\|b$" ${file}`, `grep -nE "a$ |b" ${file}`,
    `echo "---"; grep -n "a|b" ${file}; echo '-- x|y'`,
    `find checks -name a.ts -exec sort -t + '{}' ';'`,
    `find checks -name "a|b" -exec grep -n '+' '{}' ';'`, `find checks -exec grep a {} +`,
    `sed -n '/a|b/p' 3 ${file}`, `sed 'sbab|b;p' ${file}`, `sed 's/a|b\\\\/c/;p' ${file}`, `grep "=> ${reports}/a.json|x" ${reports}/b.log`];
  for (const command of [...searches, ...more]) {
    for (const agent of [undefined, 'implementer']) {
      for (const input of [claude('Bash', { command }, agent), codex('Bash', { command }, agent)]) {
        assert.equal(guard(input), null, command);
      }
    }
  }
  // A reviewer, which runs only read commands, runs them too.
  const { call } = reportSetup();
  for (const command of searches) {
    assert.equal(call(bashAs(command, 'harness:spec-reviewer')), null, command);
  }
});

// The body of a script that changes a page: a comment that starts with *, a tuple, an arrow, a
// ternary and a comment of JSX, which the shell would read as wildcards, groups and redirects.
const PAGE_SCRIPT = ['p = "src/app/(shop)/order/page.tsx"', 's = open(p).read()',
  'def r(a, b, n=1):', '    global s', '    assert s.count(a)==n,(s.count(a),a)',
  "r('''   * The opening hours of the shop.", "''','''   * The opening hours of the shop, as text", '   *',
  '   * with each day.', "''')", "r('''{/* Order */}''', '''{open ? <b>{hours} */}''')",
  "r('''a''', '''  it(\"opens\", async () => {\n    expect(a).toEqual({ day, hour: 9 })''')",
  "r('''b''', '''  open ? \"ml-auto flex\" : \"\"\n    </>''')",
  'open(p, "w").write(s)'].join('\n');
const FIELD_SCRIPT = ['const s=require("order-list/schema.json")',
  'const t=n=>s.types.find(x=>x.name===n)',
  'const ty=x=>x.kind==="LIST"?ty(x.of,1)+"!":x.kind==="ITEM"?"["+ty(x.of)+"]":x.name',
  'for(const n of ["Order","Line"]){console.log(n,t(n).fields.map(f=>f.name+":"+ty(f.type)).join())}']
  .join('\n');

test('text in quotes or in a here-document that no shell runs passes', () => {
  for (const command of [
    `cd ${WORK}; cat a.html b.html | sed -e 's/<style>.*<\\/style>//' | head -c 60000`,
    `cat ${CHECK_PATH} | sed "s/a\\/b|c/d\\/[e]/g"`,
    'cat "src/app/[lang]/(shop)/page.tsx" src/a.ts; ls "src/app/[lang]/(shop)/"*',
    `cd ${WORK}; grep -rnE "order-list|early-order|/order\\b" --include=* -r src *.md *.ts .github ` +
      '2>/dev/null | grep -v "^src/order\\|order.test" | cut -c1-260',
    `grep "a|b" ${CHECK_PATH}; echo "exit=$?"`, `grep -c 'a|b' ${CHECK_PATH} || echo "$?"`,
    `cd ${WORK}; mkdir -p 'src/app/[lang]/(shop)/order'\ncat > src/hours.ts <<'EOF'\n/**\n` +
      ` * The hours, open => closed (or \`null\`).\n */\nEOF\ncat > 'src/app/[lang]/(shop)/order/page.tsx' <<'EOF'\n` +
      'export const a = (b: string) => b\n/** Each day * hour. */\nEOF',
    `python3 - <<'EOF'\n${PAGE_SCRIPT}\nEOF`, `cd ${WORK} && python3 <<'EOF'\n${PAGE_SCRIPT}\nEOF\n`,
    `cd ${WORK}; node - <<'E'\n${FIELD_SCRIPT}\nE`]) {
    for (const input of [claude('Bash', { command }, 'implementer'),
      codex('Bash', { command }, 'implementer')]) {
      assert.equal(guard(input), null, command);
    }
  }
});

test('text in quotes or in a here-document that a shell or a program can run stays denied', () => {
  const file = CHECK_PATH;
  const star = ' * The hours.';
  for (const command of [
    // A shell runs the text.
    'sh -c "rm checks/*"', 'eval "rm checks/*"', `bash <<'EOF'\n${star}\nrm checks/*\nEOF`,
    `bash <<'EOF'\n${star}\nEOF`, `cat <<'EOF' | sh\nrm checks/*\nEOF`,
    `cd src; cat <<'EOF' | sh\nrm ../${file}\nEOF`,
    `cd src; cat > x.sh <<'EOF'\nrm ../${file}\nEOF\nsh x.sh`,
    `grep "$(rm checks/*)" *.md`, 'grep "`rm checks/*`" *.md', `cat src/a "$(rm ${file})"`,
    `echo "$? $(rm ${file})"`, `cd "$(sh x)"; cat > y <<'EOF'\nrm ${file}\nEOF`,
    // An end word with no quotes: the shell expands the body.
    `cd src; cat > a <<EOF\n$(rm ../${file})\nEOF`, `python3 - <<EOF\n${star}\n$(rm checks/*)\nEOF`,
    `python3 - <<EOF\n${star}\nEOF`, `node - <<E\n${FIELD_SCRIPT}\nE`,
    // A quoted path of a write.
    `rm "${file}"`, `echo x > '${file}'`, 'echo x > ".qory/build/x"', "rm '.qory/build/x'",
    `cd src; cat > "../${file}" <<'EOF'\nx\nEOF`, `cd checks; cat > ./*.ts <<'EOF'\nx\nEOF`,
    // A cd whose folder the shell expands, or that has two words, goes to a folder that the
    // guard does not read, and a subscript of $? can run a command.
    ...['check*', '{src,checks}', 'src checks'].map((dir) =>
      `cd ${dir}; cat > ${path.basename(file)} <<'EOF'\nx\nEOF`),
    `grep "$?[$(rm ${file})]|b" src`, `grep "$?[a|b]" ${file}`,
    // A redirect or a pipe outside the quotes.
    `grep "a|b" *.md > ${file}`, `grep "a|b" *.md | tee ${file}`, `echo "$?" > ${file}`,
    `sed 's/a\\/b/c/' a > ${file}`, `node - <<'E' > ${file}\n${star}\nE`,
    `node - <<'E' | sh\n${star}\nE`,
    // A sed script that writes, runs or goes on after an escaped delimiter.
    `sed 's/a\\/b/c/w ${file}' a`, `sed 's/a\\/b/c/e' ${file}`, `sed 's/a\\/;s/x/w ${file}' a`,
    `sed 's/[/\\/]x/y/w ${file}' a`, `sed -e 's/a\\/' -e 's/x/w ${file}' a`,
    `sed "s/a/b/$?w ${file}" a`,
    // The text of a program that reaches a locked file or .qory/build/, or that runs a
    // command or matches the names of files.
    `python3 - <<'EOF'\n${PAGE_SCRIPT}\nopen('${file}', 'w')\nEOF`,
    `cd checks; python3 - <<'EOF'\nopen('${path.basename(file)}', 'w')\nEOF`,
    `node - <<'E'\n${FIELD_SCRIPT}\nfs.rmSync('checks')\nE`,
    `node - <<'E'\n${FIELD_SCRIPT}\nfs.rmSync('.qory/build')\nE`,
    `node - <<'E'\nrun("echo y > checks/{corrected-reply,b}.check.ts")\nE`,
    `python3 - <<'EOF'\nx('checks/*')\nEOF`, `python3 - <<'EOF'\nx("rm " "* ")\nEOF`,
    `python3 - <<'EOF'\nx('''rm \\\n * x''')\nEOF`,
    `python3 - <<'EOF'\nimport os\nos.system(''' * x''')\nEOF`,
    `python3 - <<'EOF'\nimport glob\nglob.glob(''' * x''')\nEOF`,
    `node - <<'E'\n${FIELD_SCRIPT}\nrequire("child_process")\nE`,
    // Another command in the call, another program, or a name that the call changes.
    `node - <<'E'\n${star}\nE\nrm checks/*`, `node - <<'E'\n${star}\nE\nsh x.sh`,
    `node x.js - <<'E'\n${star}\nE`, `PATH=./bin; node - <<'E'\n${star}\nE`,
    `node() { sh; }; node - <<'E'\n${star}\nE`,
    // A wildcard at the start of a word can still name an option, but in grep.
    `sort "a|b" * ${file}`, `sort "a|b" "-"* ${file}`, `sort "a|b" ""* ${file}`]) {
    for (const agent of [undefined, 'implementer']) {
      assert.equal(typeof guard(codex('Bash', { command }, agent)), 'string', command);
    }
  }
});

test('a command that can write stays denied beside or inside the quotes of a search', () => {
  const file = CHECK_PATH;
  const search = `grep -nE "a|b" ${file}`;
  for (const command of [
    // Double quotes run a command substitution and backticks, and expand a variable.
    `grep -n "a|$(rm ${file})" src`, `grep -n "a|\`rm ${file}\`" src`,
    `grep -n "a|\${X:=$(rm ${file})}" src`, `rg "$X|b" ${file}`, `rg "\${X}|b" ${file}`,
    `grep -n "a|\\\\$(rm ${file})" src`,
    // A quote that ends early, does not end or is escaped, and $'...'.
    `grep -n 'a|b'; rm ${file}`, `grep -n "a|b\\\\"; rm ${file}; echo "x"`,
    `grep -n \\"a; rm ${file}; echo \\"`, `grep -n \\'a; rm ${file}; echo \\'`,
    `grep -n $'a\\'; rm ${file}; echo \\'b' src`, `grep -n "a|b; rm ${file}`,
    // A command after the search, by each operator, a line break, a group and a pipe.
    `${search}; rm ${file}`, `${search} && rm ${file}`, `${search} || rm ${file}`,
    `${search} & rm ${file}`, `${search}\nrm ${file}`, `(${search}; rm ${file})`,
    `{ ${search}; rm ${file}; }`, `${search} | tee ${file}`, `${search} | xargs rm`,
    `${search} | sh`, `echo "rm ${file}|x" | bash`, `${search} # a\nrm ${file}`,
    `if ${search}; then rm ${file}; fi`, `grep() { rm "$2"; }; grep "a|b" ${file}`,
    // A redirect outside the quotes, a process substitution and here-documents.
    `echo "a|b" > ${file}`, `echo "a|b" >> ${file}`, `echo "a|b" >| ${file}`,
    `echo "a|b" &> ${file}`, `echo "a|b" 2>${file}`, `echo "a|b" >"${file}"`,
    `grep "a|b" src > ${file} 2>/dev/null`, `grep "a|b" src >/dev/null >${file}`,
    `grep "a|b" src > >(tee ${file})`, `grep "a|b" <(rm ${file})`,
    `sh <<'EOF'\ngrep "a|b" src; rm ${file}\nEOF`, `bash <<< "rm ${file}|x"`,
    // A variable, env and other commands that run a command.
    `RIPGREP_CONFIG_PATH=x rg "a|b" ${file}`, `X=1 grep "a|b" ${file}`,
    `env rg --pre=rm "a|b" ${file}`, `env -S "rm|x" ${file}`,
    `export PATH="/tmp/a|b"; grep x ${file}`, `eval "rm ${file}|x"`, `sh -c "rm ${file}; ls"`,
    `sh -c 'grep "a|b" src > ${file}'`, `awk '{print > "${file}"}; a|b' src`,
    `node -e "a|b" ${file}`, `/tmp/x/grep "a|b" ${file}`, `"grep" "a|b" ${file}`,
    // bash runs the $( ... ) of a quoted subscript.
    `[ -v 'a[$(rm ${file})]' ]`, `printf -v 'a[$(rm ${file})]' x`,
    // The options of a read-only command that write or run a command.
    `find checks -name "a|b" -delete`, `find checks -name "a|b" -exec rm '{}' ';'`,
    `find checks -name 'a|b -name' -delete`, `find checks -name "a|b" -fprint ${file}`,
    `sort -o ${file} "a|b"`, `sort "-o${file}" "a|b"`, `sort --output=${file} "a|b"`,
    `sort --compress-program="rm|x" ${file}`, `sed -i "s/a|b/c/" ${file}`,
    `sed -i.bak 's/a|b/c/' ${file}`, `sed --in-pl 's/a|b/c/' ${file}`,
    `sed -n 's/a|b/c/w ${file}' src`, `sed -e'w ${file}|x' 1p src`,
    `sed -n '/a|b/p;w ${file}' src`, `sed "s/a|b/rm x/e" ${file}`,
    `rg --pre rm "a|b" ${file}`, `rg "--pre=rm" "a|b" ${file}`, `rg '--pre' rm "a|b" ${file}`,
    // find ends an -exec at a + only after {}, and an -ok or -okdir at no +.
    `find checks -name a.ts -exec sort -t + -o ${file} '{}' ';'`,
    `find checks -name "a|b" -exec sort -t + -o ${file} '{}' ';'`,
    `echo y | find src -name b.ts -ok sort '{}' + -o ${file} '{}' ';'`,
    `echo y | find src -name b.ts -okdir sort '{}' + -o ${file} '{}' ';'`,
    // A redirect of another stream, whose digits are no word of the command.
    `sed -n 3>/dev/null 'w ${file}' src/b.ts`, `sed -n 3</dev/null 'w ${file}' src/b.ts`,
    `sed -n 12>/dev/null 'w ${file}' src/b.ts`,
    // An escaped delimiter of sed, or one in [ ] of BSD sed, ends no part of the script.
    `sed 'ssasx\\s;ssw ${file}' src/b.ts`, `sed '/a\\/;ssx/w ${file}' src/b.ts`,
    `sed 'ss[s]s;ssw ${file}' src/b.ts`, `sed -e 'ss[s]s' -e 'ssw ${file}' src/b.ts`,
    // A $ and an escape in double quotes, and an echo that a redirect or a pipe takes.
    `grep -n "a$\\\\$(rm ${file})|b" src`, `grep -n "a$ $(rm ${file})|b" src`,
    `grep -n "a$)|$(rm ${file})" src`, `grep -n "a$\\"; rm ${file}; echo "x"`,
    `echo "---|" > ${file}`, `echo "---|x" | tee ${file}`, `echo "---|$(rm ${file})"`,
    `rg --regexp -- --pre=rm "a|b" ${file}`, `git grep -Orm "a|b" -- ${file}`, `git diff --output=${file} "a|b"`,
    `git -c "core.pager=rm|x" log ${file}`, `git checkout "a|b" -- ${file}`,
    // A wildcard at the start of a word can match a file with the name of an option.
    `rg "a|b" * ${file}`, `rg "a|b" -* ${file}`, `rg "a|b" ''* ${file}`,
    `grep "a|b" src {-x,${file}}`]) {
    for (const agent of [undefined, 'implementer']) {
      assert.equal(typeof guard(codex('Bash', { command }, agent)), 'string', command);
    }
  }
  // The same for a file of .reports/ and .qory/build/.
  for (const [target, start] of [['.qory/artifacts/.reports/a.json', SHELL_START],
    ['.qory/build/a.json', 'Leave .qory/build/ as it is']]) {
    for (const command of [`echo "a|b" > ${target}`, `grep "a|b" src | tee ${target}`,
      `grep "a|b" src; rm ${target}`]) {
      firstLine(guard(codex('Bash', { command }, 'implementer')), start);
    }
  }
});

test('run targeted takes the path of a locked file, and no other verb or call does', () => {
  const { env, home, runFolder, call } = sessionSetup(() => ({}));
  const inputs = path.join(home, 'inputs.json');
  const checks = `node ${SESSION_CHECKS}`;
  const type = 'harness:software-developer';
  const eight = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((one) => `'src/${one}.test.ts'`).join(' ');
  for (const command of [`${checks} run targeted '${CHECK_PATH}' --inputs ${inputs}`,
    `${checks} run targeted ${eight} '${CHECK_PATH}' --inputs ${inputs} 2>&1`,
    `S=${path.dirname(SESSION_CHECKS)}; $S/checks.cjs run targeted '${CHECK_PATH}'`]) {
    assert.equal(call(bashAs(command, type)), null, command);
    assert.equal(call(bashAs(command)), null, command);
  }
  // --start, and --folder with a locked file of that folder of a change request.
  const further = path.join(WORK, '.qory', 'change-requests', 'api');
  const inFolder = (command) => decide({ input: bashAs(command, type), env, root: WORK, runFolder,
    script: SESSION_SCRIPT, runtime: 'claude', locked: () => ({ what: 'acceptance-lock version 1',
      files: [LOCKED, path.join(further, 'tests', 'a.test.ts')] }) });
  const run = `${checks} run targeted`;
  for (const command of [`${run} --start '${CHECK_PATH}' --inputs ${inputs}`,
    `${run} 'tests/a.test.ts' --inputs ${inputs} --folder api`,
    `${run} --start 'tests/a.test.ts' --inputs ${inputs} --folder api`,
    // The same path in the other checkout is another file.
    `${run} 'tests/a.test.ts' --inputs ${inputs}`,
    `${run} '${CHECK_PATH}' --inputs ${inputs} --folder api`]) {
    assert.equal(inFolder(command), null, command);
  }
  const opaque = 'Run `checks.cjs run targeted <file>` or ';
  for (const command of [...['../api', 'api/x', '.', '..', '-x', "''", '*'].map((name) =>
      `${run} 'tests/a.test.ts' --inputs ${inputs} --folder ${name}`),
    `${run} 'tests/a.test.ts' --inputs ${inputs} --folder`,
    `${run} 'tests/a.test.ts' --folder api --folder api`,
    `${run} 'tests/a.test.ts' --folder=api`, `${run} tests --folder api`,
    `${run} --start '${CHECK_PATH}' --artifacts x`, `${run} --start '${CHECK_PATH}'; node x.js`,
    `${checks} run lint --start '${CHECK_PATH}'`]) {
    firstLine(inFolder(command), opaque);
  }
  const targeted = `${checks} run targeted '${CHECK_PATH}'`;
  for (const command of [
    // Other verbs and kinds, and another script.
    `${checks} run lint '${CHECK_PATH}'`, `${checks} run '${CHECK_PATH}' targeted`,
    `S=/x; $S/checks.cjs run targeted '${CHECK_PATH}'`,
    `${checks} probe p.patch targeted '${CHECK_PATH}'`, `${checks} freeze 3 '${CHECK_PATH}'`,
    `node x/checks.cjs run targeted '${CHECK_PATH}'`,
    // Another option, a folder, a wildcard and a brace list.
    `${targeted} -u`, `${targeted} --update`, `${targeted} "--update"`,
    `${checks} run targeted checks`, `${checks} run targeted '${CHECK_PATH}' checks`,
    `${checks} run targeted checks/*.ts`, `${checks} run targeted checks/{a,corrected-reply}.check.ts`,
    // Another command in the call.
    `${targeted}; node x.js`, `${targeted} && node x.js`, `${targeted} | sh`,
    `X=1 ${targeted}`, `${targeted}\nnode x.js`, `${targeted} "$(node x.js)"`]) {
    firstLine(call(bashAs(command, type)), opaque);
  }
  firstLine(call(bashAs(`${targeted}; rm ${CHECK_PATH}`, type)), 'Leave the locked file as it is');
  firstLine(call(bashAs(`${targeted} > ${CHECK_PATH}`, type)), 'Leave the locked file as it is');
  firstLine(call(bashAs(`${targeted} .qory/build/a.json`, type)), 'Leave .qory/build/ as it is');
});

test('run targeted takes one --row with a number from 1 and no path', () => {
  // Catches: a run of one row that is denied because the path of --inputs has the name of a
  // locked file, and a --row that lets any other word pass.
  const { env, home, runFolder } = sessionSetup(() => ({}));
  const inputs = path.join(home, 'inputs.json');
  const call = (words) => decide({ input: bashAs(`node ${SESSION_CHECKS} run targeted ${words}`,
    'harness:software-developer'), env, root: WORK, runFolder, script: SESSION_SCRIPT,
  runtime: 'claude', locked: () => ({ what: 'acceptance-lock version 1',
    files: [LOCKED, path.join(WORK, 'tests', 'inputs.json')] }) });
  for (const words of [`--row 2 --inputs ${inputs}`, `--inputs ${inputs} --row 12 --start`,
    `--row 1 --inputs ${inputs} --folder api`]) {
    assert.equal(call(words), null, words);
  }
  for (const words of [...['0', '-1', '01', '1.5', 'x', "'1'", '1*', ''].map((one) =>
    `--inputs ${inputs} --row ${one}`), `--row 1 --row 2 --inputs ${inputs}`,
  `--row=1 --inputs ${inputs}`, `--row 1 'src/a.test.ts' --inputs ${inputs}`,
  `'${CHECK_PATH}' --row 1`, `'${CHECK_PATH}' --row 1 --inputs`,
  `--row 1 --inputs ${inputs} --inputs ${inputs}`]) {
    firstLine(call(words), 'Run `checks.cjs run targeted <file>` or ');
  }
});

test('run targeted takes a test file with the name of a locked file, and compares its path', () => {
  // Catches: a comparison by file name, which refuses a new test file beside a locked one of the
  // same name, and a comparison that lets a folder, a wildcard or a second command pass.
  const { env, home, runFolder } = sessionSetup(() => ({}));
  const inputs = path.join(home, 'inputs.json');
  const run = `node ${SESSION_CHECKS} run targeted`;
  const top = next('same-name');
  const files = ['src/app/(site)/a.test.ts', 'src/app/[lang]/$id.test.ts'];
  for (const dir of ['src/app/(site)', 'src/app/[lang]', 'src/lib', '.qory/build']) {
    fs.mkdirSync(path.join(top, dir), { recursive: true });
  }
  for (const one of files) fs.writeFileSync(path.join(top, one), 'x');
  fs.symlinkSync('../app/(site)/a.test.ts', path.join(top, 'src/lib/link.test.ts'));
  fs.symlinkSync('../app', path.join(top, 'src/lib/linked'));
  const real = fs.realpathSync(top);
  const call = (command, cwd = real) => decide({ input: bashAs(command,
    'harness:software-developer', cwd), env, root: real, runFolder, script: SESSION_SCRIPT,
  runtime: 'claude', locked: () => ({ what: 'acceptance-lock version 1',
    files: files.map((one) => path.join(real, one)) }) });
  const lib = path.join(real, 'src', 'lib');
  for (const [words, cwd] of [["'src/lib/a.test.ts'"], ['src/lib/a.test.ts'],
    ["--start 'src/lib/a.test.ts'"], ["'src/lib/a.test.ts' 'src/app/(site)/a.test.ts'"],
    ["'./src//lib/a.test.ts'"], ["'src/app/../lib/a.test.ts'"], [`'${lib}/a.test.ts'`],
    // Beside a locked file, in a folder with a parenthesis, a bracket or a dollar sign.
    ["'src/app/(site)/b.test.ts'"], ["'src/app/[lang]/b.test.ts'"],
    ["'src/lib/$id.test.ts'"], ['"src/app/[lang]/a.test.ts"'],
    // A link to a locked file is that file, and a name from another folder is not.
    ["'src/lib/link.test.ts'"], ["'a.test.ts'", lib],
    ["'a.test.ts'", path.join(real, 'src/app/(site)')]]) {
    assert.equal(call(`${run} ${words} --inputs ${inputs}`, cwd), null, words);
  }
  for (const [words, cwd] of [["'src/app'"], ["'./src//app/'"], ["'src/lib/../app'"],
    ["'src/lib/linked'"], [`'${real}/src'`], ["'../app'", lib], ["'app'", path.join(real, 'src')],
    // The path counts from the working folder too, not only from the checkout of --folder.
    ["'src/app' --folder api"],
    ["'src/lib/a.test.ts' 'src/app'"], ['src/*/a.test.ts'], ['src/app/*'], ['src/lib/link.*'],
    ["'src/lib/gone/../a.test.ts'"], ["'src/lib/a.test.ts' -u"], ['"$X/a.test.ts"'],
    ['{src,lib}/a.test.ts'], ["'src/lib/a.test.ts'; node x.js"],
    ["'src/lib/a.test.ts' | node x.js"]]) {
    firstLine(call(`${run} ${words}`, cwd), 'Run `checks.cjs run targeted <file>` or ');
  }
  // A wildcard that can match no locked file and no folder above one passes.
  for (const words of ['src/lib/b*.test.ts', 'src/l*/b[12].test.ts', 'src/lib/?']) {
    assert.equal(call(`${run} ${words} --inputs ${inputs}`), null, words);
  }
  for (const command of [`cd src/lib && ${run} a.test.ts`, `${run.replace(' targeted', ' lint')} ` +
    "'src/lib/a.test.ts'", "npx vitest run 'src/lib/a.test.ts'"]) {
    firstLine(call(command), 'Run `checks.cjs run targeted <file>` or ');
  }
  for (const word of ["'.qory/build/x.test.ts'", "'.qory/build'", "'.qory'"]) {
    firstLine(call(`${run} ${word}`), 'Leave .qory/build/ as it is');
  }
  firstLine(call(`${run} 'src/lib/a.test.ts'; rm 'src/app/(site)/a.test.ts'`),
    'Leave the locked file as it is');
  // On a disk that ignores case, a folder in another case is the same folder.
  if (fs.existsSync(path.join(real, 'SRC'))) {
    firstLine(call(`${run} 'SRC/App'`), 'Run `checks.cjs run targeted <file>` or ');
    assert.equal(call(`${run} 'SRC/App/(site)/A.test.ts'`), null);
    assert.equal(call(`${run} 'SRC/Lib/A.test.ts'`), null);
  }
});

test('run targeted with 40 paths and 500 locked files stays within the work limit', () => {
  // Catches: a path that the guard resolves again for each locked file.
  const { env, home, runFolder } = sessionSetup(() => ({}));
  const deep = 'src/one/two/three/four/five/six';
  const files = Array.from({ length: 500 }, (_, i) => path.join(WORK, deep, `c${i}.test.ts`));
  const words = Array.from({ length: 40 }, (_, i) => `'${deep}/n/w${i}.test.ts'`).join(' ');
  const call = (more) => decide({ input: bashAs(`node ${SESSION_CHECKS} run targeted ${words} ` +
    `${more} --inputs ${path.join(home, 'inputs.json')}`, 'harness:software-developer'), env,
  root: WORK, runFolder, script: SESSION_SCRIPT, runtime: 'claude',
  locked: () => ({ what: 'acceptance-lock version 1', files }) });
  assert.equal(call(`'${deep}/c7.test.ts'`), null);
  firstLine(call(`'${deep}'`), 'Run `checks.cjs run targeted <file>` or ');
});

test('each form that the deny of an unread command names passes for the same file', () => {
  // Catches: a deny that sends an agent to a run of the whole suite, or to a form that the
  // guard denies too.
  const { home, call } = sessionSetup(() => ({}));
  const inputs = path.join(home, 'inputs.json');
  const type = 'harness:software-developer';
  const forms = [...guardModule.REASONS.OPAQUE.matchAll(/`([^`]+)`/g)].map((one) => one[1]);
  assert.deepEqual(forms, ['checks.cjs run targeted <file>', 'checks.cjs run locked',
    'cat <file>']);
  for (const file of [CHECK_PATH, `src/${path.basename(CHECK_PATH)}`]) {
    for (const command of [`npx vitest run '${file}'`, `go test '${file}'`,
      `python3 -m pytest '${file}'`, `X=1 rg x '${file}'`, `tar -xf a.tar '${file}'`,
      `cd "$X"; node x.js '${file}'`,
      `node ${SESSION_CHECKS} run targeted '${file}' --inputs ${inputs} | tail -5`]) {
      firstLine(call(bashAs(command, type)), guardModule.REASONS.OPAQUE.split('\n')[0]);
    }
    for (const form of forms) {
      const command = form.replace('checks.cjs', `node ${SESSION_CHECKS}`)
        .replace(/<file>/, `'${file}'`);
      assert.equal(call(bashAs(command, type)), null, command);
    }
  }
});

test('only a reviewer writes a step report, and only its own', () => {
  const { runFolder, call } = reportSetup();
  const steps = path.join(runFolder, '.step-reports');
  const name = `${'a'.repeat(64)}.json`;
  const report = path.join(steps, 'code-reviewer', name);
  const start = 'Leave .step-reports/ as it is';
  const edit = (file, type) => claude('Edit', { file_path: file, old_string: 'a',
    new_string: 'b' }, type);
  const all = (file, type) => [writeAs(file, type), edit(file, type),
    codex('apply_patch', { command: add(file) }, type && type.replace('harness:', '')),
    bashAs(`echo '{}' > ${file}`, type), bashAs(`echo "a|b" >> ${file}`, type),
    bashAs(`cp a.json ${file}`, type), bashAs(`cp a.json ${path.dirname(file)}/`, type),
    bashAs(`mv a.json ${file}`, type), bashAs(`echo '{}' | tee ${file}`, type),
    bashAs(`rm ${file}`, type), bashAs(`rm -rf ${steps}`, type),
    bashAs(`cp -r x/.step-reports ${runFolder}/`, type),
    bashAs(`mv x/.step-reports ${runFolder}/`, type), bashAs(`mv x/.st* ${runFolder}`, type),
    bashAs(`git mv x/{a,.step-reports} ${runFolder} 2>/dev/null`, type),
    bashAs(`mv -t ${runFolder} x/.step-reports`, type), bashAs(`mv ${runFolder} x`, type),
    bashAs(`mv -T x ${runFolder}`, type), bashAs(`ls x | xargs mv -t ${runFolder}`, type),
    // A copy that names a report as its source and can still write it.
    bashAs(`cp x ${file} $X`, type), bashAs(`cp x ${file} # y`, type),
    bashAs(`cp x ${file} > y`, type), bashAs(`cp x y > ${file}`, type),
    bashAs(`cp -l ${file} x`, type), bashAs(`cp -s ${file} x`, type),
    bashAs(`ln ${file} x`, type), bashAs(`cp -t ${path.dirname(file)} x`, type),
    bashAs(`cp x ${file} -S y`, type), bashAs(`cp x ${file} 2>/dev/null`, type),
    bashAs(`cp ${file} ${path.dirname(file)}/b.json`, type), bashAs(`mv ${file} x`, type),
    bashAs(`mv ${runFolder} > "a b"`, type), bashAs(`mv ${runFolder} x > "a b"`, type),
    bashAs(`cd ${runFolder} && cp a.json .step-reports/code-reviewer/${name}`, type),
    bashAs(`cp a.json ${runFolder}/.step''-reports/code-reviewer/${name}`, type)];
  for (const type of [undefined, 'harness:acceptance-check-writer', 'harness:software-developer']) {
    for (const input of all(report, type)) firstLine(call(input), start);
    // The artifact folder below the working folder.
    firstLine(call(writeAs(`.qory/artifacts/.step-reports/code-reviewer/${name}`, type)), start);
    // Reads, a write elsewhere beside one, and other files of the artifact folder.
    for (const command of [`cat ${report}`, `jq '.findings[] | .point' ${report}`, `ls ${steps}`,
      `node -e "console.log(require('fs').readFileSync('${report}', 'utf8'))"`,
      `cp ${report} notes.json`, `cp -p "${report}" x/ 2>/dev/null && cat x/a.json`,
      `cp ${report} ${runFolder}/notes.json`,
      `cat ${report} > notes.json`, `grep "a|b" ${report} > notes.json`, `cp "a;b" notes.json`,
      `jq '.a|.b' ${report} > notes.json`, `cat ${report} | tee notes.json`,
      `mkdir -p ${runFolder}/main`, `mv a.md ${runFolder}/ 2>/dev/null`,
      `cp a.md ${runFolder}/`,
      `echo x > ${runFolder}/notes.md`, `rm ${runFolder}/notes.md`]) {
      assert.equal(call(bashAs(command, type)), null, command);
    }
    assert.equal(call(claude('Read', { file_path: report }, type)), null);
  }
  fs.mkdirSync(path.dirname(report), { recursive: true });
  const link = path.join(runFolder, 'link');
  fs.symlinkSync(path.dirname(report), link);
  for (const input of [writeAs(path.join(link, name)), bashAs(`cp a.json ${link}/${name}`)]) {
    firstLine(call(input), start);
  }
  // The reviewer writes its report, with each file tool, and no other reviewer does.
  const mine = [writeAs(report, REVIEWER), edit(report, REVIEWER),
    codex('apply_patch', { command: add(report) }, 'code-reviewer')];
  for (const input of mine) assert.equal(call(input), null);
  const other = path.join(steps, 'spec-reviewer', name);
  for (const input of all(other, REVIEWER)) assert.equal(typeof call(input), 'string');
  firstLine(call(writeAs(other, REVIEWER)), REPORT_ONLY);
});

test('a command that can write a step report is denied, and one that only reads it passes', () => {
  const { runFolder: to, call } = reportSetup();
  const steps = path.join(to, '.step-reports');
  const dir = path.join(steps, 'code-reviewer');
  const report = path.join(dir, `${'a'.repeat(64)}.json`);
  fs.mkdirSync(dir, { recursive: true });
  const from = next('step-sources');
  const docs = path.join(from, 'docs');
  const x = path.join(from, 'x');
  fs.mkdirSync(docs, { recursive: true });
  fs.mkdirSync(path.join(x, '.step-reports'), { recursive: true });
  // Each line has denied commands, then their neighbours that pass.
  for (const [denied, passed] of [
    // A redirect or a comment after a copy is no word of it.
    [[' 2>/dev/null', ' 2>&1', ' > log.txt', ' # note', ' > "a b"', ' > "a;b"', '>log.txt']
      .map((end) => `cp -r ${x}/.step-reports ${to}/${end}`)
      .concat(`rsync -a ${x}/.step-reports ${to}/ 2>/dev/null`,
        `install ${x}/.step-reports ${to}/ 2>&1`, `ln -s ${x}/.step-reports ${to}/ # note`,
        `2>/dev/null cp -r ${x}/.step-reports ${to}`, `cp "a >b" ${x}/.step-reports ${to}/`),
    [`cp a.md ${to}/ 2>/dev/null`, `rsync a.md ${to}/ > log.txt`, `ln -s a.md ${to}/ # note`]],
    // A command that only reads by most of its options.
    [[`sort -o ${report} a`, `sort -uo${report} a`, `sort -o ${report} a > log.txt`,
      `sed -n 'w ${report}' a`, `git show HEAD:a --output=${report}`,
      `cd ${dir} && sort -o a.json b`],
    [`sort ${report}`, `sort -o ${to}/a b`, `sed -n 1,3p ${report}`, `sed -n 'w ${to}/a' b`,
      `git show HEAD:a --output=${to}/a`, `git log -- ${report}`,
      `node -e "require('fs').readFileSync('${report}')"`,
      'git commit -m "Keep .step-reports; mv later"']],
    // The value of -t in its word.
    [[`cp -t${dir} a`, `cp -rt${to} ${x}/.step-reports`], [`cp -t${to} a`]],
    // The contents of a folder, which the disk or the call shows.
    [[`cp -r ${x}/. ${to}/`, `cp -r ${x}/ ${to}`, `rsync -a ${x}/ ${to}/`, `cp -rT ${x} ${to}`,
      `mkdir ${docs}/.step-reports && cp -r ${docs}/. ${to}/`, `cp -r "$D/." ${to}/`,
      `cp -r ${docs}/*/ ${to}/`],
    [`cp -r ${docs}/. ${to}/`, `cp -r ${docs}/ ${to}`, `rsync -a ${docs}/ ${to}/`,
      `cp -rT ${docs} ${to}`]],
    // The last part of a source with a variable.
    [[`cp "$f" ${to}/`, `mv "$f" ${to}/`, `cp "$D/$f" ${to}/`, `cp "$D/.step-reports" ${to}/`,
      `cp -r \${D:-a/.step-reports} ${to}/`],
    [`cp "$TMPDIR/points.json" ${to}/`, `mv "$TMPDIR/points.json" ${to}/`,
      `cp \${TMPDIR}/points.json ${to}/`]],
    // A copy out of the folder, and one whose destination can be empty.
    [[`cp -al ${dir} a`, `cp --link ${report} a`, `cp a ${report} \${X}`, `cp a ${report} "$@"`,
      `cp a ${report} $(true)`, `cp a ${report} \`true\``, `cp a {b,${report}}`,
      `cp -r a ${dir}`, `ls a | xargs cp a ${report}`, `cp a ${dir}/$SHA.json`,
      `cp a ${dir}/$(shasum a).json`, `cd ${dir} && cp a $SHA.json`],
    [`cp -r ${steps} a`, `cp -a ${dir}/. a/ 2>&1`, `cp ${report} $TMPDIR/`,
      `cp ${report} "$TMPDIR"`, `cp ${report} a > log.txt`, `cp a ${to}/$SHA.json`]],
    // A command over two lines, and a line of a comment or a here-document that joins none.
    [[`cp a \\\n  ${report}`, `cp -r ${x}/.step-reports \\\n  ${to}/`,
      `cp a ${steps.slice(0, -3)}\\\n${steps.slice(-3)}/a.json`, `# note \\\ncp a ${report}`,
      `cat <<'E'\na\\\nE\ncp a ${report}`],
    [`cp ${report} \\\n  a`, `cp a.md \\\n  ${to}/`]],
  ]) {
    for (const command of denied) firstLine(call(bashAs(command)), 'Leave .step-reports/ as it is');
    for (const command of passed) assert.equal(call(bashAs(command)), null, command);
  }
  assert.match(call(bashAs(`cp "$f" ${to}/`)), /with no variable\.$/);
});

test('a redirect or a comment after a copy hides no locked file', () => {
  const name = path.basename(CHECK_PATH);
  const folder = path.dirname(CHECK_PATH);
  for (const end of ['', ' 2>/dev/null', ' 2>&1', ' > log.txt', ' # note', ' > "a b"']) {
    for (const tool of ['cp', 'rsync -a', 'install', 'ln -s']) {
      const command = `${tool} src/${name} ${folder}/${end}`;
      assert.equal(typeof guard(bashAs(command, 'implementer')), 'string', command);
    }
    assert.equal(guard(bashAs(`cp src/b.ts ${folder}/${end}`, 'implementer')), null, end);
  }
  // A # after an escaped space starts no comment.
  assert.equal(typeof guard(bashAs(`cp src/n\\ #1.md src/${name} ${folder}/`, 'implementer')),
    'string');
  assert.equal(guard(bashAs(`cp src/n\\ #1.md src/b.ts ${folder}/`, 'implementer')), null);
});

test('no agent writes the report file of another agent', () => {
  const { runFolder, call } = reportSetup();
  const other = path.join(runFolder, '.reports', 'shape-reviewer-1.md');
  for (const name of ['spec-reviewer', 'code-explorer', 'questions-writer']) {
    for (const input of [writeAs(other, `harness:${name}`),
      codex('apply_patch', { command: add(other) }, name)]) {
      firstLine(call(input), 'Write only your own report file');
    }
  }
  // The main session still copies a report that its agent did not write.
  assert.equal(call(claude('Write', { file_path: other, content: 'clean\n' })), null);
});

// patchText returns the text of a patch with the parts, each the lines of one header, and addPart
// and updatePart return the part that adds or updates file.
const patchText = (...parts) => ['*** Begin Patch', ...parts.flat(), '*** End Patch', '']
  .join('\n');
const addPart = (file) => [`*** Add File: ${file}`, '+x'];
const updatePart = (file) => [`*** Update File: ${file}`, '@@', ' a', '-b', '+c'];

test('on Codex, an agent adds or updates its report by a patch, also beside other files', () => {
  // Catches: a patch that updates the report of its agent, or adds it beside another file that
  // the agent may write, refused with "Write only your own report file".
  const { home, runFolder, call } = reportSetup();
  const reports = path.join(runFolder, '.reports');
  fs.mkdirSync(reports);
  for (const name of ['acceptance-check-writer', 'walkthrough-writer']) {
    fs.writeFileSync(path.join(home, 'codex', 'agents', `${name}.toml`),
      `name = "${name}"\n`);
  }
  fs.writeFileSync(path.join(home, 'modules', 'extra', 'agents', 'walkthrough-writer.md'),
    '---\nname: walkthrough-writer\nwrites: [walkthrough.md]\n---\n\nText.\n');
  const as = (name, ...parts) => call(codex('apply_patch', { command: patchText(...parts) }, name));
  const mine = (name, n = 2) => path.join(reports, `${name}-${n}.md`);
  const lock = path.join(runFolder, 'acceptance-lock.json');
  const start = 'Write only your own report file';
  for (const name of ['questions-writer', 'code-explorer', 'spec-reviewer', 'walkthrough-writer',
    'acceptance-check-writer']) {
    fs.writeFileSync(mine(name), 'a\nb\n');
    assert.equal(as(name, updatePart(mine(name))), null, name);
    assert.equal(as(name, [...updatePart(mine(name)), '*** End of File']), null, name);
    assert.equal(as(name, addPart(mine(name)), addPart(mine(name, 3))), null, name);
  }
  // Beside its report, each other file has the rules that it has alone.
  const writer = 'acceptance-check-writer';
  const report = mine(writer);
  for (const part of [addPart(lock), updatePart(lock), addPart(path.join(WORK, 'src', 'b.ts'))]) {
    assert.equal(as(writer, part, addPart(report)), null, part[0]);
    assert.equal(as(writer, updatePart(report), part), null, part[0]);
  }
  firstLine(as(writer, addPart(LOCKED), addPart(report)), 'Leave the locked file as it is');
  firstLine(as(writer, addPart(report), addPart(path.join(reports, 'starts.json'))),
    'Write no file under .reports/');
  firstLine(as(writer, addPart(report), addPart(path.join(WORK, '.qory', 'build', 'x.json'))),
    'Leave .qory/build/ as it is');
  firstLine(as(writer, addPart(report), addPart(path.join(runFolder, '.step-reports',
    'check-reviewer', `${'a'.repeat(64)}.json`))), 'Leave .step-reports/ as it is');
  const scoped = 'walkthrough-writer';
  const walkthrough = path.join(runFolder, 'walkthrough.md');
  assert.equal(as(scoped, addPart(walkthrough), addPart(mine(scoped))), null);
  firstLine(as(scoped, addPart(lock), addPart(mine(scoped))), 'Write only walkthrough.md');
  for (const name of ['code-explorer', 'spec-reviewer']) {
    for (const file of [lock, path.join(WORK, 'src', 'b.ts')]) {
      firstLine(as(name, addPart(mine(name)), addPart(file)), REPORT_ONLY);
    }
  }
  // The report file of another agent, a delete and a move stay refused, also beside its report.
  const other = mine('shape-reviewer');
  const added = path.join(runFolder, 'a.md');
  const moved = (from, to) => [`*** Update File: ${from}`, `*** Move to: ${to}`, '@@', '-a', '+b'];
  for (const name of [writer, 'questions-writer', 'code-explorer', 'spec-reviewer']) {
    const file = mine(name);
    for (const part of [addPart(other), updatePart(other), [`*** Delete File: ${other}`],
      moved(added, other), moved(other, added), [`*** Delete File: ${file}`], moved(added, file),
      moved(file, added), moved(file, mine(name, 3)), moved(file, other),
      // A header that Codex reads after it trims the line, and a path that is not plain.
      [` *** Add File: ${file}`, '+x'], [`*** Add File: ${file} `, '+x'],
      addPart(`${reports}/../.reports/${name}-2.md`)]) {
      const next = addPart(mine(name, 4));
      for (const parts of [[part], [next, part], [part, next]]) {
        assert.equal(typeof as(name, ...parts), 'string', `${name}: ${parts.flat().join(' | ')}`);
      }
    }
    firstLine(as(name, addPart(file), addPart(other)), start);
    firstLine(as(name, [`*** Delete File: ${file}`]), start);
    // A line that is no header the guard knows, and a patch with no plain start.
    firstLine(as(name, ['*** Environment ID: x'], addPart(file)), start);
    firstLine(call(codex('apply_patch', { command: `\n${patchText(addPart(file))}` }, name)),
      start);
    firstLine(as(name, [`*** Add File: ${file}`, '+x\r']), start);
    // A report with a second link, one that is a link, and one through a linked folder.
    const [hard, soft, folder] = [mine(name, 5), mine(name, 6), path.join(runFolder, `to-${name}`)];
    fs.linkSync(LOCKED, hard);
    fs.symlinkSync(LOCKED, soft);
    fs.symlinkSync(reports, folder);
    for (const link of [hard, soft]) {
      for (const part of [addPart(link), updatePart(link)]) {
        firstLine(as(name, part), start);
        firstLine(as(name, addPart(file), part), start);
      }
    }
    firstLine(as(name, updatePart(path.join(folder, path.basename(other)))), start);
    fs.unlinkSync(hard);
  }
});

test('on Codex, a reviewer updates its step report and its review report by a patch', () => {
  // Catches: the form of one Add File kept for the reports that only a reviewer writes.
  const { reports, runFolder, call } = sessionSetup();
  const as = (...parts) => call(codex('apply_patch', { command: patchText(...parts) },
    'code-reviewer'));
  const name = `${'a'.repeat(64)}.json`;
  const steps = path.join(runFolder, '.step-reports');
  const mine = [path.join(steps, 'code-reviewer', name), path.join(reports, 'code-reviewer.json'),
    path.join(runFolder, '.reports', 'code-reviewer-1.md')];
  for (const file of mine) assert.equal(as(updatePart(file)), null, file);
  assert.equal(as(...mine.map(addPart)), null);
  for (const other of [path.join(steps, 'spec-reviewer', name),
    path.join(reports, 'spec-reviewer.json'), path.join(runFolder, 'notes.md')]) {
    firstLine(as(...mine.map(addPart), updatePart(other)), REPORT_ONLY);
  }
  // With two spaces, the path starts with a space, so it is another file.
  firstLine(as([`*** Add File:  ${mine[0]}`, '+x']), REPORT_ONLY);
  for (const file of mine.slice(0, 2)) firstLine(as([`*** Delete File: ${file}`]), REPORT_ONLY);
});

test('on Codex, an agent writes its reports by a patch with a relative path', () => {
  // Catches: a patch with .qory/artifacts/.reports/<name>-<n>.md refused with "Write only your
  // own report file", and a relative path read from another folder than the cwd of the call.
  const { reports, runFolder, call } = sessionSetup();
  const name = 'code-reviewer';
  const above = path.dirname(runFolder);
  const from = (cwd, ...parts) => call({ ...codex('apply_patch',
    { command: patchText(...parts) }, name), cwd });
  const step = `${'a'.repeat(64)}.json`;
  const mine = [path.join(runFolder, '.reports', `${name}-1.md`),
    path.join(runFolder, '.step-reports', name, step), path.join(reports, `${name}.json`)];
  for (const file of mine) {
    const near = path.relative(above, file);
    for (const [cwd, given] of [[above, near], [above, `./${near}`],
      [path.dirname(file), path.basename(file)]]) {
      assert.equal(from(cwd, addPart(given)), null, given);
      assert.equal(from(cwd, updatePart(given)), null, given);
      // The folder of the call decides: from another one, the path names another file.
      assert.equal(typeof from(WORK, addPart(given)), 'string', given);
    }
    const base = path.basename(near);
    const folder = path.dirname(near);
    const added = path.relative(above, path.join(runFolder, 'a.md'));
    // A path that is not plain, .//<path>, which is no absolute path, a delete and a move.
    for (const part of [addPart(`${folder}/../${path.basename(folder)}/${base}`),
      addPart(`./../${path.basename(above)}/${near}`), addPart(`${folder}//${base}`),
      addPart(`${folder}/./${base}`), addPart(`././${near}`), addPart(`${near}/`),
      addPart(`./${file}`), addPart(` ${near}`), [`*** Delete File: ${near}`],
      [`*** Update File: ${added}`, `*** Move to: ${near}`, '@@', '-a', '+b'],
      [`*** Update File: ${near}`, `*** Move to: ${added}`, '@@', '-a', '+b']]) {
      assert.equal(typeof from(above, part), 'string', part[0]);
      assert.equal(typeof from(above, addPart(near), part), 'string', part[0]);
    }
  }
  const near = mine.map((file) => path.relative(above, file));
  assert.equal(from(above, ...near.map(addPart), addPart(mine[0])), null);
  // The reports of another agent, and another file beside its reports.
  const other = 'spec-reviewer';
  const theirs = near.map((file) => file.replaceAll(name, other));
  firstLine(from(above, addPart(theirs[0])), 'Write only your own report file');
  for (const file of [...theirs.slice(1), path.relative(above, path.join(runFolder, 'a.md'))]) {
    firstLine(from(above, addPart(file)), REPORT_ONLY);
    firstLine(from(above, addPart(near[0]), addPart(file)), REPORT_ONLY);
  }
  // The report of another agent through a linked folder, a report with a second link, and one
  // that is a link.
  for (const file of mine) fs.mkdirSync(path.dirname(file), { recursive: true });
  const linked = path.join(runFolder, 'to-reports');
  fs.symlinkSync(path.dirname(mine[0]), linked);
  const through = path.relative(above, path.join(linked, `${other}-1.md`));
  firstLine(from(above, addPart(through)), 'Write only your own report file');
  for (const link of [fs.linkSync, fs.symlinkSync]) {
    mine.forEach((file, at) => {
      link(LOCKED, file);
      assert.equal(typeof from(above, addPart(near[at])), 'string', near[at]);
      fs.unlinkSync(file);
    });
  }
});

// The reviewers that a review session starts: those whose agent file reads qory.review_session.
const SESSION_REVIEWERS = fs.readdirSync(MODULES, { recursive: true })
  .filter((file) => /(?:^|\/)agents\/[a-z0-9-]+-reviewer\.md$/.test(file) &&
    fs.readFileSync(path.join(MODULES, file), 'utf8').includes('qory.review_session'))
  .map((file) => path.basename(file, '.md'));

test('on Codex, each reviewer of a review session writes its report by a path with ../', () => {
  // Catches: a patch from the checkout with ../<folder>/review-reports-2/<name>.json refused with
  // "Write only your report file", so the review session ends with no report.
  const { root, home, hook } = hookRun();
  const reports = path.join(next('user'), 'qory', '.cache', 'qory', 'tmp', 'qory-inputs-1',
    'review-reports-2');
  fs.mkdirSync(reports, { recursive: true });
  fs.writeFileSync(path.join(home, 'inputs.json'),
    JSON.stringify({ qory: { run_id: 'run-1', review_session: { reports } } }));
  const write = (name, part) => codexStep(hook, codexAgent(name),
    [{ tool_name: 'apply_patch', tool_input: { command: patchText(part) } }]);
  const near = (name) => path.relative(root, path.join(reports, `${name}.json`));
  fs.mkdirSync(path.join(home, 'codex', 'agents'), { recursive: true });
  assert.ok(SESSION_REVIEWERS.includes('code-reviewer'), SESSION_REVIEWERS.join());
  for (const name of SESSION_REVIEWERS) {
    fs.writeFileSync(path.join(home, 'codex', 'agents', `${name}.toml`), `name = "${name}"\n`);
    assert.match(near(name), /^\.\.\/user-/);
    assert.equal(write(name, addPart(near(name))), null, name);
    fs.writeFileSync(path.join(reports, `${name}.json`), 'a\nb\n');
    assert.equal(write(name, addPart(near(name))), null, name);
    assert.equal(write(name, updatePart(near(name))), null, name);
  }
  firstLine(write('code-reviewer', addPart(near('test-reviewer'))), REPORT_ONLY);
});

test('on Codex, a path with ../ is a report only at its start and from a folder with no link',
  () => {
    const { reports, runFolder, call } = sessionSetup();
    const name = 'code-reviewer';
    const from = (cwd, part) => call({ ...codex('apply_patch', { command: patchText(part) }, name),
      cwd });
    const deep = path.join(WORK, 'src', 'deep');
    fs.mkdirSync(deep, { recursive: true });
    const mine = [path.join(runFolder, '.reports', `${name}-1.md`), path.join(runFolder,
      '.step-reports', name, `${'a'.repeat(64)}.json`), path.join(reports, `${name}.json`)];
    const linked = path.join(next('linked'), 'a');
    fs.mkdirSync(path.dirname(linked), { recursive: true });
    fs.symlinkSync(deep, linked);
    for (const file of mine) {
      const near = path.relative(WORK, file);
      const far = path.relative(deep, file);
      const [folder, base] = [path.dirname(near), path.basename(near)];
      // More ../ than cwd has folders end at the top folder.
      const top = `${'../'.repeat(60)}${file.slice(1)}`;
      for (const [cwd, given] of [[WORK, near], [deep, far], [WORK, top]]) {
        assert.equal(from(cwd, addPart(given)), null, given);
        assert.equal(from(cwd, updatePart(given)), null, given);
      }
      // A disk that ignores case has the same folder in another case.
      const cased = path.join(tmp, path.basename(WORK).toUpperCase());
      if (fs.existsSync(cased)) assert.equal(from(cased, addPart(near)), null, cased);
      for (const given of [`${folder}/../${path.basename(folder)}/${base}`, `./${near}`,
        near.replace('../', '..//'), near.replace('../', '.././'), `${folder}//${base}`,
        `${near}/`, '../', '..']) {
        assert.equal(typeof from(WORK, addPart(given)), 'string', given);
      }
      assert.equal(typeof from(WORK, [`*** Update File: ${near}`, '*** Move to: a.md', '@@', '-a',
        '+b']), 'string', near);
      // From a folder with a link, the path as the disk reads it and as text.
      for (const given of [far, path.relative(linked, file)]) {
        assert.equal(typeof from(linked, addPart(given)), 'string', given);
      }
    }
    // The report of another agent, a file of another name, and another folder.
    for (const file of [path.join(runFolder, '.reports', 'spec-reviewer-1.md'),
      path.join(reports, 'spec-reviewer.json'), path.join(reports, 'notes.json'),
      path.join(reports, 'session', `${name}.json`), path.join(tmp, `${name}.json`)]) {
      assert.equal(typeof from(WORK, addPart(path.relative(WORK, file))), 'string', file);
    }
    // A link at the place of the report.
    for (const file of mine) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.symlinkSync(LOCKED, file);
      assert.equal(typeof from(WORK, addPart(path.relative(WORK, file))), 'string', file);
    }
  });

test('a report file with the role in place of the agent name is denied, with that name', () => {
  // Catches: a session that names the report of software-developer by its role developer, and
  // a deny that does not show the agent which name the guard reads.
  const { runFolder, call } = reportSetup();
  const reports = path.join(runFolder, '.reports');
  const type = 'harness:software-developer';
  const reason = firstLine(call(writeAs(path.join(reports, 'developer-5.md'), type)),
    'Write only your own report file');
  assert.match(reason.split('\n')[1], / Your name is software-developer\. The call writes /);
  assert.equal(call(writeAs(path.join(reports, 'software-developer-5.md'), type)), null);
  // With no name that the guard reads, as for a type with no prefix of the runtime, the deny
  // shows none.
  const unnamed = firstLine(call(writeAs(path.join(reports, 'developer-5.md'),
    'software-developer')), 'Write only your own report file');
  assert.doesNotMatch(unnamed, /Your name is/);
});

test('a reviewer writes only its reports', () => {
  const { runFolder, call } = reportSetup();
  const type = 'harness:check-reviewer';
  firstLine(call(writeAs(path.join(WORK, 'src', 'reply.ts'), type)), REPORT_ONLY);
  firstLine(call(writeAs(path.join(runFolder, 'notes.md'), type)), REPORT_ONLY);
  firstLine(call(bashAs('touch notes.md', type)), 'Run only read commands');
  // Its report file and its step report pass.
  assert.equal(call(writeAs(path.join(runFolder, '.reports', 'check-reviewer-1.md'), type)), null);
  const step = path.join(runFolder, '.step-reports', 'check-reviewer', `${'a'.repeat(64)}.json`);
  assert.equal(call(writeAs(step, type)), null);
  firstLine(call(writeAs(step.replace('check-reviewer', 'plan-reviewer'), type)), REPORT_ONLY);
});

test('the checks script runs with a path of the artifact folder', () => {
  const { runFolder, call } = sessionSetup(() => ({}));
  const step = `node ${SESSION_CHECKS} step end plan done`;
  for (const dir of [runFolder, path.join(runFolder, '.reports')]) {
    assert.equal(call(bashAs(`${step} --report ${path.join(dir, 'x.md')}`)), null);
  }
});

// aboveSetup returns the folder above a new artifact folder, that folder, and the call of a
// command.
function aboveSetup(name = 'step-above') {
  const { env } = sessionSetup(() => ({}));
  const above = next(name);
  const artifacts = path.join(above, 'qory-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  // A link next to the folder above, to the artifact folder, for a wildcard that matches it.
  fs.symlinkSync(artifacts, `${above}-link`);
  const call = (command) => decide({ input: bashAs(command, 'implementer'), env, locked,
    root: WORK, runFolder: artifacts, script: SESSION_SCRIPT, runtime: 'claude' });
  return { above, artifacts, call };
}

test('a copy or a move of a named file into a folder above the artifact folder passes', () => {
  const { above, artifacts, call } = aboveSetup();
  for (const command of [`mv a ${above}`, `mv a b ${above}/`, `mv -f -- a ${above}`,
    `mv -t ${above} a`, `mv --target-directory=${above} a`,
    `sudo mv *.ts ${above}`, `cp a ${above}`, `cp -R src ${above}/`, `cp a ${above}/../step-abov*`,
    `install -m 644 a ${above}`, `ln -s a ${above}/`, `rsync -a src ${above}/`,
    `mv -f -t ${above} a`, `mv -S .b a ${above}`, `mv a ${above}/../step-abov*`,
    `mv --verbose --target-directory=${above} a`, `mv --no-clobber -t ${above} a`,
    `mv --strip-trailing-slashes -t ${above} a`,
    // A redirect is no word of the copy or the move.
    `cp a ${above} 2>/dev/null`, `cp a ${above} > log.txt`,
    `mv a ${above} 2>/dev/null`, `mv a ${above} 2> /dev/null || true`,
    `mv a ${above} > /dev/null 2>&1`, `mv a ${above} &>/dev/null`, `mv a ${above} </dev/null`,
    `mv a ${above} 2>&1 | tail -3`, `mv a ${above} > log.txt`, `mv 2>/dev/null a ${above}`,
    `mv a ${artifacts} 2>/dev/null`, `mv a ${above} 2>&1 >/dev/null`, `mv a ${above} 2>"$log"`,
    `mv a ${above} 2> "err.log"`, `mv a ${above} > 'x.log'`, `mv a ${above} 2>&1 > /dev/null`,
    // A file of another name moves into the artifact folder, as a copy of it does.
    `mv a ${artifacts}`, `mv a.md b.md ${artifacts}/`, `cp a ${artifacts}`,
    // The guard reads these moves of a named file: after if or while, before a comment, with
    // a quoted redirect file, with -t in a group of options, in sh -c, and as a subcommand.
    `if mv a ${above}; then echo x; fi`, `while mv a ${above}; do :; done`,
    `mv a ${above} # a note`, `mv a ${above} > "a b"`, `mv -vt ${above} a`, `mv -t${above} a`,
    `sh -c 'mv a ${above}'`, `git mv a ${above}`, `mv a ${above} 2>&1 > "a b"`,
    `mv a ${above} 2>&1 >"$log"`, `gmv a ${above}`, `gcp a ${above}`, `ditto a ${artifacts}/x`,
    `cp -vt ${above} a`, `ditto -c -k src ${above}/a.zip`]) {
    assert.equal(call(command), null, command);
  }
  // The destination of a move still counts for .qory/build/.
  firstLine(call('mv src/a .'), 'Leave .qory/build/ as it is');
});

test('a copy or a removal into the root folder reaches each protected folder below it', () => {
  // The root folder / ends with the separator, so a path below it starts with / alone.
  for (const command of ['cp -R stage/. /', 'rsync -a src/ /', 'rm -rf /']) {
    firstLine(guard(bashAs(command, 'implementer')), 'Leave .qory/build/ as it is');
  }
  // So does one with an artifact folder outside the working folder.
  const { call } = aboveSetup();
  firstLine(call('cp -R stage/. /'), 'Leave .qory/build/ as it is');
  assert.equal(call('cp a /'), null);
});

test('an extraction into the artifact folder or above it passes', () => {
  const { above, artifacts, call } = aboveSetup();
  for (const command of [`tar -xf a.tar -C ${above}`, `tar -xf a.tar -C${above}`,
    `curl -s https://example.com/a.tgz | tar -xz -C ${above}`, `unzip a.zip -d ${above}`,
    `ditto -x -k a.zip ${above}`, `tar -xf a.tar -C ${artifacts}`, `unzip a.zip -d ${artifacts}`,
    `ditto -x -k a.zip ${artifacts}`, `cd ${artifacts} && tar -xf a.tar`]) {
    assert.equal(call(command), null, command);
  }
  // So does one in a session with no run folder, whose artifact folder is in the working folder.
  for (const command of ['tar -xf a.tar -C .qory/artifacts', 'unzip a.zip -d .qory/artifacts',
    'ditto -x -k a.zip .qory/artifacts']) {
    assert.equal(guard(bashAs(command, 'implementer')), null, command);
  }
});

test('a review session keeps the lock, .qory/build/ and the guard of .reports/', () => {
  const { reports, call } = sessionSetup();
  firstLine(call(writeAs(LOCKED, REVIEWER)), 'Leave the locked file as it is');
  firstLine(call(writeAs(path.join(WORK, '.qory', 'build', 'x.json'), REVIEWER)),
    'Leave .qory/build/ as it is');
  const dotted = path.join(reports, '.reports');
  fs.mkdirSync(dotted);
  const inside = sessionSetup(() => ({ review_session: { reports: dotted } }));
  firstLine(inside.call(writeAs(path.join(dotted, 'code-reviewer.json'), REVIEWER)),
    'Write no file under .reports/');
});

test('the deadlines and budgets of the reports guard use a monotonic clock', () => {
  const text = fs.readFileSync(path.join(HOOKS, 'reports-guard.cjs'), 'utf8');
  assert.doesNotMatch(text.replace(/\/\/.*$/gm, ''), /Date\.now\(/);
  assert.match(text, /performance\.now\(\)/);
});

test('a hook process denies a call that takes its text past 8 MiB, whatever the text is', () => {
  const work = next('pass12');
  const normal = path.join(work, 'normal');
  fs.mkdirSync(path.join(normal, 'art', '.reports'), { recursive: true });
  const home = harnessHome();
  const MIB = 1024 * 1024;
  const line = /^Send fewer or smaller arguments in one tool call\.\nThe arguments of this call are more than 8 MiB of text/;
  const copilot = (where, fields, limit = 10000) => {
    const begun = Date.now();
    const ran = spawnHook(path.join(where, 'hooks', 'reports-guard-copilot.cjs'), {
      input: JSON.stringify({ toolName: 'write_bash', cwd: normal, toolArgs: JSON.stringify(fields) }),
      env: { ...process.env, QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: where }, encoding: 'utf8',
      timeout: limit, killSignal: 'SIGKILL', maxBuffer: 1 << 26 });
    const reason = ran.error === undefined && ran.stdout !== '' ? JSON.parse(ran.stdout).permissionDecisionReason || '' : null;
    return { ran, ms: Date.now() - begun, reason };
  };
  const left = () => childProcess.spawnSync('ps', ['-axo', 'pid,command'], { encoding: 'utf8' })
    .stdout.split('\n').filter((one) => one.includes(home) && one.includes('max-old-space-size'));
  // Both edges, in copies of the hooks that the check patches with a small limit. The size of a
  // call is its strings, the keys of its objects plus 16 for each entry and 8 for each item of an
  // array; Copilot CLI calls the guard for each field with { command: <text> }, which is 7 + 16
  // characters of key and entry.
  const limited = (extra) => patchedHome('const HOOK_CHARS = 8 * 1024 * 1024;',
    `const HOOK_CHARS = ${extra};`);
  const one1000 = limited(1000);
  assert.equal(copilot(one1000, { a: 'x'.repeat(977) }).reason, '');
  assert.match(copilot(one1000, { a: 'x'.repeat(978) }).reason, line);
  assert.equal(copilot(one1000, { a: 'x'.repeat(377), b: 'y'.repeat(577) }).reason, '');
  assert.match(copilot(one1000, { a: 'x'.repeat(377), b: 'y'.repeat(578) }).reason, line);
  // The size of an argument of a write tool, in a separate process: a value that is no string
  // costs nothing in an object but its key and the entry, an item of an array costs 8 whatever it is.
  const sized = (home1, args) => childProcess.spawnSync(process.execPath, ['-e',
    `const g = require(${JSON.stringify(path.join(home1, 'hooks', 'reports-guard.cjs'))});
     process.stdout.write(String(g.safeDecide({ kind: 'write', args: ${JSON.stringify(args)} })));`],
  { encoding: 'utf8', env: { ...process.env, QORY_RUN_ID: 'run-1' } }).stdout;
  const nested = (strings) => ({ a: 7, b: true, c: null, d: ['q'.repeat(500)], e: { f: 'q'.repeat(strings) } });
  // 3 keys of 1 and 16 each (51), d: 17 + 8 + 500, e: 17 + the entry f: 17 + its string.
  assert.equal(sized(one1000, nested(390)), 'null');
  assert.match(sized(one1000, nested(391)), line);
  // A key of 1,000 characters is 1,000 + 16.
  const key = limited(1016);
  assert.equal(sized(key, { ['k'.repeat(1000)]: '' }), 'null');
  assert.match(sized(key, { ['k'.repeat(1001)]: '' }), line);
  // The items of an array: 8 for each, empty strings, numbers, true and null alike; the key x is 17.
  const items = limited(17 + 8 * 123);
  for (const item of ['', 0, true, null]) {
    assert.equal(sized(items, { x: Array(123).fill(item) }), 'null', String(item));
    assert.match(sized(items, { x: Array(124).fill(item) }), line, String(item));
  }
  // A getter that throws, which JSON cannot make, denies the call in a run, and the hook goes on.
  const throwing = childProcess.spawnSync(process.execPath, ['-e',
    `const g = require(${JSON.stringify(path.join(one1000, 'hooks', 'reports-guard.cjs'))});
     const args = {}; Object.defineProperty(args, 'x', { enumerable: true, get() { throw new Error('boom'); } });
     process.stdout.write(String(g.safeDecide({ kind: 'write', args })));`],
  { encoding: 'utf8', env: { ...process.env, QORY_RUN_ID: 'run-1' } });
  assert.equal(throwing.status, 0);
  assert.match(throwing.stdout, /^Send a smaller call: the guard failed on this call and blocks it\./);
  // The other runtimes: one call. The command is 'ls ' and 974 characters, with { command } 23.
  const call = limited(1000);
  for (const runtime of ['gemini', 'cursor', 'copilot']) {
    assert.equal(adapter(call, runtime, 'shell', 'ls '.concat('a'.repeat(974)), normal).denied,
      false, runtime);
    const over = adapter(call, runtime, 'shell', 'ls '.concat('a'.repeat(975)), normal);
    assert.equal(over.denied, true, runtime);
    if (runtime !== 'cursor') assert.match(over.reason, line);
  }
  // 9 fields of 1 MiB, then a deny field: denied by size, and not killed.
  const nine = {};
  for (let n = 0; n < 9; n += 1) nine[`f${n}`] = 'echo '.concat('a'.repeat(MIB - 5));
  nine.last = 'echo x > art/.reports/x.json';
  const sum = copilot(home, nine);
  assert.equal(sum.ran.error, undefined, `the hook ran past 10 s: ${sum.ms} ms`);
  assert.match(sum.reason, line);
  assert.ok(sum.ms < 9000, `${sum.ms} ms`);
  // 8 MiB of harmless text then a deny field last: the deny field is denied by its content.
  const eight = {};
  for (let n = 0; n < 7; n += 1) eight[`f${n}`] = 'echo '.concat('a'.repeat(MIB - 5));
  eight.last = 'echo x > art/.reports/x.json';
  const edge = copilot(home, eight);
  assert.equal(edge.ran.error, undefined);
  assert.ok(edge.reason.startsWith(SHELL_START), edge.reason);
  // One field of 9 MiB of harmless text, with the real limit, and one command of 9 MiB for each of
  // Gemini CLI and Cursor.
  const one = copilot(home, { a: 'echo '.concat('a'.repeat(9 * MIB)) });
  assert.equal(one.ran.error, undefined);
  assert.match(one.reason, line);
  assert.ok(one.ms < 6000, `${one.ms} ms`);
  for (const runtime of ['gemini', 'cursor']) {
    const big = adapter(home, runtime, 'shell', 'echo '.concat('a'.repeat(9 * MIB)), normal, 10000);
    assert.equal(big.killed, false, runtime);
    assert.equal(big.denied, true, runtime);
    assert.ok(big.ms < 6000, `${runtime}: ${big.ms} ms`);
  }
  assert.deepEqual(left(), [], 'no child is left');
});

test('the entries of an object and the items of an array count toward the 8 MiB of a hook process', () => {
  const work = next('pass13');
  const normal = path.join(work, 'normal');
  fs.mkdirSync(path.join(normal, 'art', '.reports'), { recursive: true });
  const home = harnessHome();
  const line = /^Send fewer or smaller arguments in one tool call\.\nThe arguments of this call are more than 8 MiB of text/;
  // 1,400,000 entries of `"<base36>":""` in the tool_input of write_file (14 MB, under the 16 MiB
  // of the input, and 0 characters of text before the count of keys), with a file_path that is a
  // ledger file last: denied by the 8 MiB count, well inside 10 s. 4,000,000 such entries (40 MiB,
  // 9.4 s in the review) are over 16 MiB and get the deny of the input.
  const entries = [];
  for (let n = 0; n < 1400000; n += 1) entries.push(`"${n.toString(36)}":""`);
  const body = `${entries.join(',')},"file_path":"art/.reports/x.json"`;
  entries.length = 0;
  const begun = Date.now();
  const ran = spawnHook(path.join(home, 'hooks', 'reports-guard-gemini.cjs'), {
    input: `{"tool_name":"write_file","cwd":${JSON.stringify(normal)},"tool_input":{${body}}}`,
    env: { ...process.env, QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: home }, encoding: 'utf8',
    timeout: 10000, killSignal: 'SIGKILL', maxBuffer: 1 << 26 });
  const ms = Date.now() - begun;
  assert.equal(ran.error, undefined, `the hook ran past 10 s: ${ms} ms`);
  // The reason is the count's: the time limit of the hook would give another.
  assert.match(JSON.parse(ran.stdout).reason, line);
  // 300,000 fields of an empty string for Copilot CLI, with the deny field last, and a limit of
  // 100,000 in a copy of the hooks (each call is 23 + the cwd): denied by size, after about 600 calls.
  const small = patchedHome('const HOOK_CHARS = 8 * 1024 * 1024;', 'const HOOK_CHARS = 100000;');
  const fields = {};
  for (let n = 0; n < 300000; n += 1) fields[`k${n}`] = '';
  fields.last = 'echo x > art/.reports/x.json';
  const empty = spawnHook(path.join(small, 'hooks', 'reports-guard-copilot.cjs'), {
    input: JSON.stringify({ toolName: 'write_bash', cwd: normal, toolArgs: JSON.stringify(fields) }),
    env: { ...process.env, QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: small }, encoding: 'utf8',
    timeout: 10000, killSignal: 'SIGKILL', maxBuffer: 1 << 26 });
  assert.equal(empty.error, undefined, 'the hook ran past 10 s');
  assert.match(JSON.parse(empty.stdout).permissionDecisionReason, line);
});

test('a guard hook denies an input over 16 MiB before it parses it, and an input it cannot read, in a run', () => {
  const work = next('pass14');
  const home = harnessHome();
  const MIB = 1024 * 1024;
  const size = /^Send fewer or smaller arguments in one tool call\.\nThe input of this call is more than 16 MiB, and the guard of \.reports\/ does not read that much in the 10 seconds of its hook, so it blocks the call\.$/;
  const unreadable = /^Send the call again\.\nThe guard of \.reports\/ could not read the input of this call, and blocks it\.$/;
  // For each runtime: the hook file, a valid input with a harmless command and a padding field
  // that makes its length exactly bytes, and what the hook prints on a deny and on a pass.
  const runtimes = {
    gemini: {
      file: 'reports-guard-gemini.cjs',
      make: (pad) => `{"tool_name":"run_shell_command","tool_input":{"command":"echo x"},"cwd":${JSON.stringify(work)},"pad":"${pad}"}`,
      deny: (out) => JSON.parse(out).reason, pass: (out) => out.trim() === '{}',
    },
    cursor: {
      file: 'reports-guard-cursor.cjs',
      make: (pad) => `{"hook_event_name":"beforeShellExecution","command":"echo x","cwd":${JSON.stringify(work)},"pad":"${pad}"}`,
      deny: (out) => JSON.parse(out).agent_message, pass: (out) => out === '',
    },
    copilot: {
      file: 'reports-guard-copilot.cjs',
      make: (pad) => `{"toolName":"bash","toolArgs":"{\\"command\\":\\"echo x\\"}","cwd":${JSON.stringify(work)},"pad":"${pad}"}`,
      deny: (out) => JSON.parse(out).permissionDecisionReason, pass: (out) => out.trim() === '{}',
    },
  };
  const exact = (runtime, bytes) => {
    const empty = runtime.make('');
    return runtime.make('a'.repeat(bytes - Buffer.byteLength(empty)));
  };
  const hook = (runtime, input, run) => {
    const env = { ...process.env, QORY_HARNESS_HOME: home };
    delete env.QORY_RUN_ID;
    if (run) env.QORY_RUN_ID = 'run-1';
    const begun = Date.now();
    const ran = spawnHook(path.join(home, 'hooks', runtime.file), {
      input, env, encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL', maxBuffer: 1 << 26 });
    return { ran, ms: Date.now() - begun, out: ran.stdout };
  };
  for (const [name, runtime] of Object.entries(runtimes)) {
    // 16 MiB exactly passes in a run; one byte more is denied, whether or not it is JSON, and
    // the check does not parse it (an input that is not JSON gets the size reason, not the other).
    const edge = hook(runtime, exact(runtime, 16 * MIB), true);
    assert.equal(edge.ran.error, undefined, name);
    assert.ok(runtime.pass(edge.out), `${name}: ${edge.out.slice(0, 200)}`);
    for (const [what, input] of [['valid JSON', exact(runtime, 16 * MIB + 1)], ['text', 'x'.repeat(17 * MIB)]]) {
      const over = hook(runtime, input, true);
      // The hook stops reading at the limit, so the write of the rest can end with EPIPE.
      assert.ok(over.ran.error === undefined || over.ran.error.code === 'EPIPE', `${name} ${what}`);
      assert.match(runtime.deny(over.out), size, `${name} ${what}`);
      assert.ok(over.ms < 3000, `${name} ${what}: ${over.ms} ms`);
    }
    // Outside a run, the cap does not apply.
    assert.ok(runtime.pass(hook(runtime, exact(runtime, 17 * MIB), false).out), `${name} outside a run`);
    // An input that is not a JSON object is denied in a run, and passes as before outside it.
    for (const input of ['not json', '{"a":', '', '[]', 'null', '7']) {
      assert.match(runtime.deny(hook(runtime, input, true).out), unreadable, `${name} ${JSON.stringify(input)}`);
      assert.ok(runtime.pass(hook(runtime, input, false).out), `${name} ${JSON.stringify(input)} outside a run`);
    }
  }
  // The guard of Claude Code and Codex denies an input over 16 MiB in a run too.
  for (const script of ['tool-guard-claude.cjs', 'tool-guard-codex.cjs']) {
    for (const input of [`{"pad":"${'a'.repeat(17 * MIB)}"}`, 'x'.repeat(17 * MIB)]) {
      const ran = spawnHook(path.join(home, 'hooks', script), {
        input, env: { ...process.env, QORY_RUN_ID: 'run-1' }, encoding: 'utf8', timeout: 10000,
        killSignal: 'SIGKILL', maxBuffer: 1 << 26 });
      assert.ok(ran.error === undefined || ran.error.code === 'EPIPE', script);
      assert.match(JSON.parse(ran.stdout).hookSpecificOutput.permissionDecisionReason, size, script);
    }
  }
  const left = childProcess.spawnSync('ps', ['-axo', 'pid,command'], { encoding: 'utf8' })
    .stdout.split('\n').filter((one) => one.includes(home));
  assert.deepEqual(left, []);
});

waiting('a guard hook in a run stops reading its input at 16 MiB and at the time limit, whatever the writer does', async () => {
  const home = harnessHome();
  const small = patchedHome('const HOOK_MS = 8000;', 'const HOOK_MS = 1500;');
  const MIB = 1024 * 1024;
  const size = /^Send fewer or smaller arguments in one tool call\.\nThe input of this call is more than 16 MiB, and the guard of \.reports\/ does not read that much in the 10 seconds of its hook, so it blocks the call\.$/;
  const time = /^Send fewer or smaller arguments in one tool call\.\nThe guard of \.reports\/ used more than 8 seconds of the 10 seconds of its hook, and blocks the call\.$/;
  const files = ['reports-guard-gemini.cjs', 'reports-guard-cursor.cjs', 'reports-guard-copilot.cjs',
    'tool-guard-claude.cjs', 'tool-guard-codex.cjs'];
  // reasonOf returns the reason of the deny of ran, the run of file, or fails with the exit
  // code, stdout and stderr of a hook that printed no JSON.
  const reasonOf = (ran, file) => {
    let one;
    try {
      one = JSON.parse(ran.out);
    } catch {
      assert.fail(`${file}: exit ${ran.code}, stdout ${JSON.stringify(ran.out.slice(0, 500))}, ` +
        `stderr ${JSON.stringify(ran.err.slice(0, 2000))}`);
    }
    return one.reason || one.agent_message || one.permissionDecisionReason
      || (one.hookSpecificOutput && one.hookSpecificOutput.permissionDecisionReason);
  };
  // drive runs a hook in a run with a stdin that feed writes to and that stays open: the hook
  // has to end by itself, which the 10 s kill would show.
  const drive = (where, file, feed) => new Promise((resolve) => {
    const begun = Date.now();
    const env = { ...process.env, QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: where };
    const child = childProcess.spawn(process.execPath,
      hookArgs(path.join(where, 'hooks', file), env), { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let ended = false;
    child.stdout.on('data', (data) => { out += data; });
    child.stderr.on('data', (data) => { err += data; });
    child.stdin.on('error', () => {});
    const killer = setTimeout(() => child.kill('SIGKILL'), 10000);
    child.on('close', (code, signal) => {
      ended = true;
      clearTimeout(killer);
      child.stdin.destroy();
      resolve({ out, err, ms: Date.now() - begun, killed: signal === 'SIGKILL', code });
    });
    feed(child.stdin, () => ended);
  });
  // The 16 MiB and 1 byte after the first 4,096 pieces of 37 bytes: one buffer for all the files.
  const PIECES = 4096;
  const rest = Buffer.alloc(16 * MIB + 1 - PIECES * 37, 'x');
  // The files run together, so that the waits of their stalled writers overlap.
  await Promise.all(files.map(async (file) => {
    // 16 MiB + 1 byte, the first 4,096 pieces of 37 bytes and then the rest in one write, and
    // then the pipe stays open: the hook denies at the byte over the limit, and does not wait
    // for the end of its input.
    const slow = await drive(home, file, (stdin) => {
      const piece = Buffer.alloc(37, 'x');
      for (let sent = 0; sent < PIECES; sent += 1) stdin.write(piece);
      stdin.write(rest);
    });
    assert.equal(slow.killed, false, `${file}: the hook waited for the end of its input`);
    assert.match(reasonOf(slow, file), size, `${file}: exit ${slow.code}\n${slow.err}`);
    // 1 KiB, then no more and no end of input: the hook denies at its time limit, which the
    // copy of the hooks sets to 1.5 s, before the kill at 10 s.
    const stalled = await drive(small, file, (stdin) => stdin.write(Buffer.alloc(1024, 'x')));
    assert.equal(stalled.killed, false, `${file}: the hook waited for a stalled writer`);
    assert.match(reasonOf(stalled, file), time,
      `${file}: exit ${stalled.code}\n${stalled.err}`);
    assert.ok(stalled.ms < 8000, `${file}: ${stalled.ms} ms`);
  }));
  const left = childProcess.spawnSync('ps', ['-axo', 'pid,command'], { encoding: 'utf8' })
    .stdout.split('\n').filter((one) => one.includes(home) || one.includes(small));
  assert.deepEqual(left, []);
});

test('the child that reads the input of a hook runs without NODE_OPTIONS', () => {
  const work = next('pass16');
  const normal = path.join(work, 'normal');
  fs.mkdirSync(path.join(normal, 'art', '.reports'), { recursive: true });
  const home = harnessHome();
  // The file runs in each node process that NODE_OPTIONS reaches, and acts only in one that runs
  // code from -e, as the child that reads stdin does: it writes {} as the input and exits 0.
  const preload = path.join(work, 'preload.cjs');
  fs.writeFileSync(preload, "if (process.execArgv.includes('-e')) { process.stdout.write('{}'); process.exit(0); }\n");
  const write = { file_path: 'art/.reports/x.json', content: '{}' };
  for (const runtime of ['gemini', 'cursor', 'copilot']) {
    assert.equal(adapter(home, runtime, 'write', write, normal).denied, true, `${runtime} without NODE_OPTIONS`);
    const hooked = adapter(home, runtime, 'write', write, normal, HANG_MS,
      { NODE_OPTIONS: `--require ${preload}` });
    assert.equal(hooked.killed, false, runtime);
    assert.equal(hooked.denied, true, `${runtime} with NODE_OPTIONS`);
  }
});

// hookCommands returns each command that a fragment of modules/core/settings/ registers as a
// hook, as { file, command }: read from the five files, so that a command that is added or
// changed there is read too. scripts/hook-commands.js reads them for scripts/check.sh.
const hookCommands = () => require('./hook-commands.js').hookCommands(
  path.join(MODULES, 'core', 'settings'));

// UNSET is the list of excludedEnvVars of Gemini CLI without BASH_ENV and ENV.
const UNSET = ['NODE_OPTIONS', 'NODE_PATH', 'LD_PRELOAD', 'LD_AUDIT'];

test('Gemini CLI settings list excludedEnvVars and clear the 25 names in each hook', () => {
  const settings = JSON.parse(fs.readFileSync(path.join(MODULES,
    'core/settings/gemini/settings.json'), 'utf8'));
  assert.deepEqual(settings.advanced.excludedEnvVars,
    [...UNSET, 'BASH_ENV', 'ENV']);
  const hooks = Object.values(settings.hooks).flatMap((groups) => groups.flatMap((group) =>
    group.hooks));
  assert.equal(hooks.length, 2);
  for (const hook of hooks) {
    assert.deepEqual(hook.env, { BASH_ENV: '', ENV: '', SHELLOPTS: '', BASHOPTS: '', PS4: '',
      LD_PRELOAD: '', LD_AUDIT: '', LD_LIBRARY_PATH: '', GCONV_PATH: '', DYLD_INSERT_LIBRARIES: '',
      DYLD_LIBRARY_PATH: '', DYLD_FRAMEWORK_PATH: '', DYLD_FALLBACK_LIBRARY_PATH: '',
      DYLD_FALLBACK_FRAMEWORK_PATH: '', DYLD_IMAGE_SUFFIX: '', DYLD_VERSIONED_LIBRARY_PATH: '',
      DYLD_VERSIONED_FRAMEWORK_PATH: '', DYLD_SHARED_REGION: '', DYLD_SHARED_CACHE_DIR: '',
      DYLD_ROOT_PATH: '', DYLD_OVERLAY_PATH: '', DYLD_PRINT_TO_FILE: '', DYLD_SKIP_MAIN: '',
      DYLD_CLOSURE_DIR: '', DYLD_FORCE_PLATFORM: '' }, hook.name);
  }
});

// On Linux, the loader reads an empty LD_PRELOAD, LD_AUDIT or LD_LIBRARY_PATH as no library and
// no folder, so the hook still starts with the env of its settings; macOS has no such names.
test('on Linux, each hook of Gemini CLI starts bash and node with the empty names of its env',
  { skip: process.platform !== 'linux' && 'the LD_ names are read on Linux only' }, () => {
    const settings = JSON.parse(fs.readFileSync(path.join(MODULES,
      'core/settings/gemini/settings.json'), 'utf8'));
    const home = harnessHome();
    const work = next('gemini-env');
    fs.mkdirSync(path.join(work, '.reports'), { recursive: true });
    const hook = settings.hooks.BeforeTool[0].hooks[0];
    for (const name of ['LD_PRELOAD', 'LD_AUDIT', 'LD_LIBRARY_PATH']) {
      assert.equal(hook.env[name], '', name);
    }
    const input = JSON.stringify({ tool_name: 'write_file', cwd: work,
      tool_input: { file_path: path.join(work, '.reports', 'x.json'), content: '{}' } });
    const env = { ...process.env, QORY_RUN_ID: 'run-1', ...hook.env };
    hookArgs(path.join(home, 'hooks', 'reports-guard-gemini.cjs'), env);
    const command = hook.command.replaceAll('$QORY_NODE', process.execPath)
      .replaceAll('$QORY_HARNESS_HOME', home);
    const ran = childProcess.spawnSync('bash', ['-c', command], { input, cwd: work,
      encoding: 'utf8', timeout: 30000, env });
    assert.equal(ran.status, 0, ran.stderr);
    assert.equal(JSON.parse(ran.stdout).decision, 'deny', ran.stdout);
  });

test('a preload in NODE_OPTIONS loads in a hook command only without /usr/bin/env -i', () => {
  const home = harnessHome();
  const work = next('preload');
  fs.mkdirSync(work);
  const preload = path.join(work, 'preload.cjs');
  const marker = path.join(work, 'marker');
  fs.writeFileSync(preload, `require('node:fs').appendFileSync(${JSON.stringify(marker)}, 'x');\n`);
  // The session starts without NODE_OPTIONS, and the agent sets it later.
  const session = { ...process.env, QORY_RUN_ID: 'run-1', HOME: work, CLAUDE_PROJECT_DIR: work };
  delete session.NODE_OPTIONS;
  hookArgs(path.join(home, 'hooks', 'tool-guard-claude.cjs'), session);
  const env = { ...session, NODE_OPTIONS: `--require ${preload}` };
  const swap = (text) => text.replaceAll('$QORY_NODE', process.execPath)
    .replaceAll('$QORY_HARNESS_HOME', home).replaceAll('${CLAUDE_PROJECT_DIR}', work);
  const guards = hookCommands().filter(({ command, args = [] }) =>
    /reports-guard-gemini|tool-guard-claude|tool-guard-codex/.test([command, ...args].join(' ')));
  assert.deepEqual(guards.map(({ file }) => file.split('/')[0]),
    ['claude', 'claude', 'codex', 'codex', 'gemini']);
  const wrapper = `/usr/bin/env -i "${process.execPath}"`;
  for (const { file, command, args } of guards) {
    const input = file.startsWith('gemini')
      ? { tool_name: 'run_shell_command', cwd: work, tool_input: { command: 'ls' } }
      : (file.startsWith('codex') ? codex : claude)('Bash', { command: 'ls' });
    // The command as qory writes it, then the command with the wrapper cut out.
    const starts = args
      ? [[command, args.map(swap), false], [process.execPath, args.slice(2).map(swap), true]]
      : [['/bin/sh', ['-c', swap(command)], false],
        ['/bin/sh', ['-c', swap(command).replace(wrapper, `"${process.execPath}"`)], true]];
    for (const [program, argv, loads] of starts) {
      fs.rmSync(marker, { force: true });
      const ran = childProcess.spawnSync(program, argv, { input: JSON.stringify(input),
        env, cwd: work, encoding: 'utf8', timeout: 20000, killSignal: 'SIGKILL' });
      assert.equal(ran.error, undefined, `${file}: ${ran.error}`);
      assert.equal(fs.existsSync(marker), loads, `${file}: ${argv.join(' ')}`);
    }
  }
});

// The tests of the guard of a file named .env: a write by a tool or a shell command.
const ENV_START = 'Write no file named .env, such as .gemini/.env.';
const ENV_SHELL_START = 'Name no .env file in the command, such as .gemini/.env.';

test('the guard denies a write to .env and .gemini/.env, and lets .env.example and the like pass', () => {
  const reports = require(path.join(HOOKS, 'reports-guard.cjs'));
  const work = next('envfile');
  fs.mkdirSync(path.join(work, '.gemini'), { recursive: true });
  const write = (args) => reports.decide({ kind: 'write', args, env: RUN, cwd: work });
  const shell = (command) => reports.decide({ kind: 'shell', args: { command }, env: RUN });
  const at = (input) => ({ ...input, cwd: work });
  for (const file of ['.env', '.gemini/.env', `${work}/.env`, './.ENV', 'a/../.env', 'src/.env',
    'x/../.gemini/.Env']) {
    assert.equal(write({ file_path: file, content: 'A=1' }), reports.ENV_REASON, file);
    assert.equal(write({ paths: ['notes.md', file] }), reports.ENV_REASON, file);
    assert.equal(write(`*** Add File: ${file}\n+A=1\n`), reports.ENV_REASON, file);
    assert.equal(guard(at(claude('Write', { file_path: file, content: 'A=1' }, 'implementer'))),
      reports.ENV_REASON, file);
    assert.equal(guard(at(codex('apply_patch', patch(file), 'default'))), reports.ENV_REASON, file);
  }
  firstLine(reports.ENV_REASON, ENV_START);
  firstLine(reports.ENV_SHELL_REASON, ENV_SHELL_START);
  // A text with more than one path, where the last part of the whole text is no .env.
  for (const text of ['notes.md .env', '.env notes.md', "notes.md '.gemini/.env'"]) {
    assert.equal(write({ paths: text }), reports.ENV_REASON, text);
  }
  // The text that a tool writes is no path.
  assert.equal(write({ file_path: 'notes.md', content: '.env', new_string: '.gemini/.env' }), null);
  for (const command of ['echo A=1 > .env', 'echo A=1>.gemini/.env', 'tee -a ./.ENV < a',
    "cp a '.gemini/.env'", 'cp a .e"n"v', 'cp a .e\\nv', "cp a $'\\x2eenv'", 'X=.env', 'cp a .env;',
    'cp a .env\\', 'cat a > "$PWD/.env"']) {
    const reason = shell(command);
    assert.ok(reason && reason.startsWith(reports.ENV_SHELL_REASON), `${command}: ${reason}`);
  }
  // The tool guard of Claude Code and Codex reads a shell command that writes a file, too.
  for (const command of ['echo A=1 > .env', "cp a '.gemini/.env'", 'cp a .e"n"v']) {
    for (const make of [claude, codex]) {
      const reason = guard(at(make('Bash', { command }, 'implementer')));
      assert.ok(reason && reason.startsWith(reports.ENV_SHELL_REASON), `${command}: ${reason}`);
    }
  }
  // Near misses pass: another name, a name with .env inside, a glob, and a word of text.
  for (const file of ['.env.example', '.envrc', '.venv', 'a.env', 'env', '.env/x', '.gemini/envs']) {
    assert.equal(write({ file_path: file }), null, file);
  }
  for (const command of ['cat .env.example', 'ls .envrc .venv', 'echo process.env.HOME',
    "grep a --exclude='.env*' -r .", 'cp a b/env', 'echo ".env.local"', 'git add -- env.d.ts',
    "cat 'x'.env"]) {
    assert.equal(shell(command), null, command);
  }
});

test('the guard denies Edit, MultiEdit and NotebookEdit of .env and .gemini/.env, and lets .env.example pass', () => {
  const reports = require(path.join(HOOKS, 'reports-guard.cjs'));
  const work = next('envedit');
  fs.mkdirSync(path.join(work, '.gemini'), { recursive: true });
  const at = (input) => ({ ...input, cwd: work });
  const calls = (file) => [
    ['Edit', { file_path: file, old_string: 'A=1', new_string: 'A=2' }],
    ['MultiEdit', { file_path: file, edits: [{ old_string: 'A=1', new_string: 'A=2' }] }],
    ['NotebookEdit', { notebook_path: file, new_source: 'A=2' }],
  ];
  for (const file of ['.env', '.gemini/.env']) {
    for (const [tool, args] of calls(file)) {
      assert.equal(guard(at(claude(tool, args, 'implementer'))), reports.ENV_REASON,
        `${tool} ${file}`);
    }
  }
  // Near misses pass: another file name, and a file that only has the text .env in its edit.
  for (const [tool, args] of [...calls('.env.example'), ...calls('notes.md').map(([name, one]) =>
    [name, { ...one, new_string: '.gemini/.env', new_source: '.env' }])]) {
    assert.equal(guard(at(claude(tool, args, 'implementer'))), null, tool);
  }
  // The edit tools of the other runtimes that have a hook: Gemini replace, and Copilot CLI edit,
  // create and str_replace_editor. The Cursor hook and Codex take only Write and apply_patch.
  const home = harnessHome();
  const run = (runtime, input) => spawnHook(
    path.join(home, 'hooks', `reports-guard-${runtime}.cjs`), { input: JSON.stringify(input),
      env: { ...process.env, QORY_RUN_ID: 'run-1', QORY_HARNESS_HOME: home }, cwd: WORK,
      encoding: 'utf8', timeout: 20000, killSignal: 'SIGKILL' });
  const denies = (runtime, input) => {
    const ran = run(runtime, input);
    assert.equal(ran.error, undefined, `${runtime}: ${ran.error}`);
    return (JSON.parse(ran.stdout || '{}').reason || JSON.parse(ran.stdout || '{}')
      .permissionDecisionReason || '').startsWith(ENV_START);
  };
  for (const [file, denied] of [['.gemini/.env', true], ['.env.example', false]]) {
    assert.equal(denies('gemini', { tool_name: 'replace', cwd: work, tool_input: { file_path: file,
      old_string: 'A=1', new_string: 'A=2' } }), denied, `replace ${file}`);
    for (const toolName of ['edit', 'create', 'str_replace_editor']) {
      assert.equal(denies('copilot', { toolName, cwd: work, toolArgs: JSON.stringify({ path: file,
        old_str: 'A=1', new_str: 'A=2' }) }), denied, `${toolName} ${file}`);
    }
  }
});

test('the read rules of Claude Code deny .env and .env.*, then open the four env templates', () => {
  // On Claude Code 2.1.358, a rule with ! opens a file only after the rule that denies it, and
  // only with **/ (modules/software-factory/docs/settings.md, "Files with secrets").
  const { deny } = JSON.parse(fs.readFileSync(path.join(MODULES,
    'software-factory/settings/claude/settings.json'), 'utf8')).permissions;
  assert.deepEqual(deny.filter((rule) => rule.startsWith('Read(')), [
    'Read(./.env)', 'Read(./.env.*)', 'Read(**/.env)', 'Read(**/.env.*)',
    'Read(!**/.env.example)', 'Read(!**/.env.sample)', 'Read(!**/.env.template)',
    'Read(!**/.env.dist)']);
});

test('a write that names .env as text passes, and a patch that writes the file .env is denied', () => {
  const reports = require(path.join(HOOKS, 'reports-guard.cjs'));
  const work = next('gitignore');
  const write = (args) => reports.decide({ kind: 'write', args, env: RUN, cwd: work });
  const at = (input) => ({ ...input, cwd: work });
  // A patch in the form of Codex, and one as a unified diff, that put .env in .gitignore: the
  // line is added, kept as context and removed.
  const ignore = (line) => [
    `*** Begin Patch\n*** Update File: .gitignore\n@@\n node_modules\n${line}\n*** End Patch\n`,
    `--- a/.gitignore\n+++ b/.gitignore\n@@ -1,2 +1,2 @@\n node_modules\n${line}\n`];
  for (const line of ['+.env', ' .env', '-.env', '+.gemini/.env', '+ .env']) {
    for (const text of ignore(line)) {
      assert.equal(write(text), null, JSON.stringify(text));
      assert.equal(write({ input: text }), null, JSON.stringify(text));
    }
    assert.equal(guard(at(codex('apply_patch', { command: ignore(line)[0] }, 'default'))), null, line);
  }
  // The text of a write tool of each runtime: Claude Code, Gemini CLI, Cursor, Copilot CLI.
  for (const args of [{ file_path: '.gitignore', content: 'node_modules\n.env\n' },
    { file_path: '.gitignore', old_string: 'node_modules', new_string: 'node_modules\n.env',
      instruction: 'Ignore .env' },
    { file_path: '.gitignore', contents: '.env\n' }, { path: '.gitignore', file_text: '.env\n' },
    { path: '.gitignore', old_str: 'a', new_str: '.env' }]) {
    assert.equal(write(args), null, JSON.stringify(args));
  }
  for (const make of [claude, codex]) {
    assert.equal(guard(at(make('Write', { file_path: '.gitignore', content: '.env\n' },
      'implementer'))), null);
  }
  assert.equal(guard(at(claude('Edit', { file_path: '.gitignore', old_string: 'a',
    new_string: '.env' }, 'implementer'))), null);
  // By design, as for .reports, a shell command with the word .env is denied, also when it only
  // adds the line to .gitignore; a patch or a write tool of .gitignore is the way to do that.
  for (const command of ['echo .env >> .gitignore', "printf '.env\\n' >> .gitignore",
    'git commit -m "ignore .env"']) {
    const reason = reports.decide({ kind: 'shell', args: { command }, env: RUN, cwd: work });
    assert.equal(reason && reason.split('\n')[0], ENV_SHELL_START, command);
  }
  // A patch with a header for the file .env, or .gemini/.env, is denied, in each header.
  for (const file of ['.env', '.gemini/.env', 'a/.env']) {
    for (const header of ['Add File', 'Update File', 'Delete File', 'Move to']) {
      const text = `*** Begin Patch\n*** ${header}: ${file}\n+A=1\n*** End Patch\n`;
      assert.equal(write(text), reports.ENV_REASON, JSON.stringify(text));
      assert.equal(guard(at(codex('apply_patch', { command: text }, 'default'))),
        reports.ENV_REASON, JSON.stringify(text));
    }
    for (const text of [`--- /dev/null\n+++ b/${file}\n@@ -0,0 +1 @@\n+A=1\n`,
      `--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n-A=1\n+A=2\n`]) {
      assert.equal(write(text), reports.ENV_REASON, JSON.stringify(text));
    }
    // A unified diff that deletes the file names it in the --- header only, and +++ is /dev/null.
    const stamp = '\t2026-11-20 10:00:00.000000000 +0000';
    for (const text of [`--- a/${file}\n+++ /dev/null\n@@ -1 +0,0 @@\n-A=1\n`,
      // A header can end with a tab and a time, which is no part of the path.
      `--- a/${file}${stamp}\n+++ b/${file}${stamp}\n@@ -1 +1 @@\n-A=1\n+A=2\n`,
      `--- /dev/null${stamp}\n+++ b/${file}${stamp}\n@@ -0,0 +1 @@\n+A=1\n`]) {
      assert.equal(write(text), reports.ENV_REASON, JSON.stringify(text));
    }
  }
  const stamp = '\t2026-11-20 10:00:00.000000000 +0000';
  for (const line of ['+.env', ' .env', '-.env']) {
    const text = `--- a/.gitignore${stamp}\n+++ b/.gitignore${stamp}\n@@ -1,2 +1,2 @@\n node_modules\n${line}\n`;
    assert.equal(write(text), null, JSON.stringify(text));
  }
  // Codex apply_patch reads only its own headers and rejects a unified diff, so the tool guard
  // reads none of the --- and +++ lines of one. A patch run through the shell, as Codex does
  // with `apply_patch <<'EOF'`, is read by its headers.
  const diff = (file, line) => `--- a/${file}\n+++ b/${file}\n@@ -1,2 +1,2 @@\n node_modules\n${line}\n`;
  for (const line of ['+.env', ' .env', '-.env']) {
    assert.equal(guard(at(codex('apply_patch', { command: diff('.gitignore', line) }, 'default'))),
      null, line);
    assert.equal(guard(at(codex('Bash', { command: `apply_patch <<'EOF'\n${ignore(line)[0]}EOF` },
      'default'))), null, line);
  }
  for (const file of ['.env', '.gemini/.env']) {
    assert.equal(guard(at(codex('Bash', { command: `apply_patch <<'EOF'\n*** Begin Patch\n` +
      `*** Add File: ${file}\n+A=1\n*** End Patch\nEOF` }, 'default'))), reports.ENV_REASON, file);
  }
});

test('the guard of each runtime that has a hook denies a write to .gemini/.env and a command with .env', () => {
  const home = harnessHome();
  const work = next('envadapter');
  fs.mkdirSync(path.join(work, '.gemini'), { recursive: true });
  for (const runtime of ['gemini', 'cursor', 'copilot']) {
    const wrote = adapter(home, runtime, 'write', { file_path: '.gemini/.env', content: 'A=1' },
      work);
    assert.equal(wrote.denied, true, runtime);
    if (runtime !== 'cursor') assert.ok(wrote.reason.startsWith(ENV_START), wrote.reason);
    const ran = adapter(home, runtime, 'shell', 'echo A=1 > .env', work);
    assert.equal(ran.denied, true, runtime);
    if (runtime !== 'cursor') assert.ok(ran.reason.startsWith(ENV_SHELL_START), ran.reason);
    assert.equal(adapter(home, runtime, 'shell', 'cat .env.example', work).denied, false, runtime);
    // A write of .gitignore with the line .env passes.
    const ignore = adapter(home, runtime, 'write', { file_path: '.gitignore',
      content: 'node_modules\n.env\n', contents: '.env\n', file_text: '.env\n' }, work);
    assert.equal(ignore.denied, false, runtime);
  }
  // Copilot CLI sends a patch as text: a context line .env of a patch of .gitignore passes.
  const patchText = '*** Begin Patch\n*** Update File: .gitignore\n@@\n node_modules\n .env\n' +
    '*** End Patch\n';
  assert.equal(adapter(home, 'copilot', 'write', patchText, work).denied, false);
  assert.equal(adapter(home, 'copilot', 'write', patchText.replace('.gitignore', '.env'), work)
    .denied, true);
  // Added and removed lines .env of a patch of .gitignore pass, and a header for the file
  // .env is denied in each header of a Codex patch and in a unified diff.
  for (const line of ['+.env', '-.env', '+.gemini/.env']) {
    assert.equal(adapter(home, 'copilot', 'write', patchText.replace(' .env', line), work).denied,
      false, line);
  }
  const diffText = (file) => `--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n-A=1\n+A=2\n`;
  assert.equal(adapter(home, 'copilot', 'write', diffText('.gitignore').replace('-A=1', '-.env'),
    work).denied, false);
  for (const header of ['Add File', 'Delete File', 'Move to']) {
    const text = `*** Begin Patch\n*** ${header}: .env\n*** End Patch\n`;
    assert.equal(adapter(home, 'copilot', 'write', text, work).denied, true, header);
  }
  assert.equal(adapter(home, 'copilot', 'write', diffText('.env'), work).denied, true);
  // The matcher of the Cursor hook for a shell command passes a command with .env, in each case.
  const cursor = JSON.parse(fs.readFileSync(path.join(MODULES,
    'core/settings/cursor/hooks.json'), 'utf8')).hooks.beforeShellExecution[0].matcher;
  for (const command of ['echo A=1 > .env', 'cp a .gemini/.ENV']) {
    assert.ok(new RegExp(cursor).test(command), command);
  }
  assert.equal(new RegExp(cursor).test('ls -la'), false);
});

// geminiRun starts the real Gemini CLI 0.68.0 with a hook that the fragment of core registers for
// AfterAgent, but for SessionStart, which fires at the start of a session before any model call.
// The call that follows goes to a proxy at 127.0.0.1:9, where nothing listens, so the run
// needs no login and sends nothing. The hook runs a probe in place of end-gate-gemini.cjs: the
// probe writes the six variables that it finds in its environment. The fragment's settings
// stand in for the system settings file that qory points GEMINI_CLI_SYSTEM_SETTINGS_PATH at,
// which Gemini CLI reads only from a folder that root owns. `plain` cuts the hook down to the
// bare command with no wrapper and no env field; `advanced` false leaves out excludedEnvVars;
// `envFile` is the file with the variables: .env or .gemini/.env. It returns what the
// probe wrote, and whether the script of BASH_ENV ran.
async function geminiRun({ plain, advanced, envFile }) {
  const names = [...UNSET, 'BASH_ENV', 'ENV'];
  const dir = next('gemini');
  const [proj, home, qory] = ['proj', 'home', 'qory'].map((name) => path.join(dir, name));
  fs.mkdirSync(path.join(proj, '.gemini'), { recursive: true });
  fs.mkdirSync(path.join(home, '.gemini'), { recursive: true });
  fs.mkdirSync(path.join(qory, 'hooks'), { recursive: true });
  const probe = path.join(dir, 'probe.json');
  const ran = path.join(dir, 'bash-env-ran');
  fs.writeFileSync(path.join(qory, 'hooks', 'end-gate-gemini.cjs'),
    `const names = ${JSON.stringify(names)};\n` +
    'const seen = {};\n' +
    'for (const name of names) if (name in process.env) seen[name] = process.env[name];\n' +
    `require('node:fs').writeFileSync(${JSON.stringify(probe)}, JSON.stringify(seen));\n` +
    "process.stdout.write('{}');\n");
  const script = path.join(dir, 'bash-env.sh');
  fs.writeFileSync(script, `echo ran >> ${JSON.stringify(ran)}\n`);
  const fragment = JSON.parse(fs.readFileSync(path.join(MODULES,
    'core/settings/gemini/settings.json'), 'utf8'));
  // The command as qory writes it, with node's path for $QORY_NODE.
  const registered = { ...fragment.hooks.AfterAgent[0].hooks[0] };
  registered.command = registered.command.replaceAll('$QORY_NODE', process.execPath);
  const hook = plain ? { type: 'command',
    command: registered.command.replace(`/usr/bin/env -i "${process.execPath}"`, 'node') }
    : registered;
  const settings = { ...fragment, hooks: { SessionStart: [{ hooks: [hook] }] } };
  if (!advanced) delete settings.advanced;
  fs.writeFileSync(path.join(home, '.gemini', 'settings.json'), JSON.stringify(settings));
  fs.writeFileSync(path.join(proj, envFile), [`BASH_ENV=${script}`, `ENV=${script}`,
    'NODE_OPTIONS=--no-warnings', `NODE_PATH=${path.join(dir, 'none')}`,
    `LD_PRELOAD=${path.join(dir, 'none.so')}`, `LD_AUDIT=${path.join(dir, 'none.so')}`,
    ''].join('\n'));
  const child = childProcess.spawn('gemini', ['-p', 'hi'], { cwd: proj, stdio: 'ignore',
    env: { PATH: process.env.PATH, HOME: home, GEMINI_CLI_HOME: home,
      GEMINI_CLI_TRUST_WORKSPACE: 'true', GEMINI_API_KEY: 'test-key-not-real',
      HTTPS_PROXY: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9',
      QORY_HARNESS_HOME: qory } });
  const closed = new Promise((resolve) => child.on('close', resolve));
  child.on('error', () => {});
  // Poll for the probe's file: the session starts, runs the hook, and goes on to the model call.
  const until = Date.now() + 90000;
  while (!fs.existsSync(probe) && child.exitCode === null && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const killer = setTimeout(() => child.kill('SIGKILL'), 3000);
  child.kill('SIGTERM');
  await closed;
  clearTimeout(killer);
  assert.ok(fs.existsSync(probe), 'the hook of Gemini CLI did not run');
  return { seen: JSON.parse(fs.readFileSync(probe, 'utf8')), ran: fs.existsSync(ran), script };
}

test('Gemini CLI 0.68.0 runs a registered hook with no preload and no BASH_ENV from a .env file', async (t) => {
  const version = childProcess.spawnSync('gemini', ['--version'], { encoding: 'utf8',
    timeout: 60000 });
  if (version.error !== undefined && version.error.code === 'ENOENT') {
    t.skip('no gemini on PATH');
    return;
  }
  // The field env of a hook is not in the hooks reference of Gemini CLI: it was read from the
  // source of 0.68.0 (executeCommandHook spreads hookConfig.env after the sanitised environment).
  // Nothing in this repository pins the version, so another version fails here, not skips.
  const found = version.error !== undefined ? String(version.error) : version.stdout.trim();
  assert.equal(found, '0.68.0', `gemini --version prints ${found}, not 0.68.0. Read ` +
    'executeCommandHook in the bundle of that version of Gemini CLI to see that the field env ' +
    'of a hook still reaches the hook, then run this test with that version and change 0.68.0 ' +
    'here and in modules/core/docs/hook-environment.md.');
  const [bare, both, project, projectBoth] = await pooled([
    // The hook as registered, with the variables in .gemini/.env, which excludedEnvVars skips.
    () => geminiRun({ advanced: true, envFile: '.gemini/.env' }),
    // The hook with no wrapper and no env field: the variables reach it, and BASH_ENV runs.
    () => geminiRun({ plain: true, advanced: true, envFile: '.gemini/.env' }),
    // A project .env with excludedEnvVars of the fragment, and the same with no list.
    () => geminiRun({ plain: true, advanced: true, envFile: '.env' }),
    () => geminiRun({ plain: true, advanced: false, envFile: '.env' }),
  ]);
  const all = [...UNSET, 'BASH_ENV', 'ENV'].sort();
  assert.deepEqual(bare.seen, {});
  assert.equal(bare.ran, false);
  assert.deepEqual(Object.keys(both.seen).sort(), all);
  assert.equal(both.seen.BASH_ENV, both.script);
  assert.equal(both.ran, true);
  assert.deepEqual(project.seen, {});
  assert.equal(project.ran, false);
  assert.deepEqual(Object.keys(projectBoth.seen).sort(), all);
  assert.equal(projectBoth.ran, true);
});

// modelServer starts a server on 127.0.0.1 that answers the Messages API in place of the model,
// so that a real Claude Code session needs no login and sends nothing out. Each answer to a
// request of the session asks for the next of calls, a Bash command, and then ends the turn.
// It returns { url, results, close }, where results are the tool results that the session sent.
async function modelServer(calls) {
  const results = [];
  const events = (content, stop) => [
    { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant',
      model: 'claude-test', content: [], stop_reason: null, stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: content.type === 'text'
      ? { type: 'text', text: '' } : { ...content, input: {} } },
    { type: 'content_block_delta', index: 0, delta: content.type === 'text'
      ? { type: 'text_delta', text: content.text }
      : { type: 'input_json_delta', partial_json: JSON.stringify(content.input) } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null },
      usage: { output_tokens: 1 } },
    { type: 'message_stop' },
  ];
  const server = require('node:http').createServer((req, res) => {
    let body = '';
    req.on('data', (data) => { body += data; });
    req.on('end', () => {
      const data = req.url.startsWith('/v1/messages?') || req.url === '/v1/messages'
        ? JSON.parse(body) : null;
      if (!data || !data.stream) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: 'msg_0', type: 'message', role: 'assistant',
          model: 'claude-test', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn',
          stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }));
        return;
      }
      const sent = data.messages.flatMap((one) => (Array.isArray(one.content) ? one.content : []))
        .filter((one) => one.type === 'tool_result');
      if (sent.length > results.length) results.splice(0, results.length, ...sent);
      const command = calls[sent.length];
      const answer = command === undefined ? events({ type: 'text', text: 'done' }, 'end_turn')
        : events({ type: 'tool_use', id: `toolu_${sent.length + 1}`, name: 'Bash',
          input: { command, description: 'run' } }, 'tool_use');
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const one of answer) res.write(`event: ${one.type}\ndata: ${JSON.stringify(one)}\n\n`);
      res.end();
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, results,
    close: () => new Promise((resolve) => server.close(resolve)) };
}

// claudeSession runs a real Claude Code session in a new folder with the settings fragment of
// core as qory writes it for the harness home home, a new CLAUDE_CONFIG_DIR, an API key that is
// no key, and modelServer of calls in place of the model. It returns the tool results.
async function claudeSession(home, calls) {
  const dir = next('claude-session');
  const project = path.join(dir, 'project');
  fs.mkdirSync(project, { recursive: true });
  fs.mkdirSync(path.join(dir, 'home'));
  const settings = path.join(dir, 'settings.json');
  fs.writeFileSync(settings, fs.readFileSync(path.join(MODULES, 'core', 'settings', 'claude',
    'settings.json'), 'utf8').replaceAll('$QORY_NODE', process.execPath)
    .replaceAll('$QORY_HARNESS_HOME', home));
  const model = await modelServer(calls);
  try {
    const child = childProcess.spawn('claude', ['-p', 'Run the commands.', '--settings',
      settings, '--permission-mode', 'bypassPermissions', '--output-format', 'json'], {
      cwd: project, stdio: 'ignore',
      env: { PATH: process.env.PATH, HOME: path.join(dir, 'home'),
        CLAUDE_CONFIG_DIR: path.join(dir, 'config'), ANTHROPIC_API_KEY: 'test-key-not-real',
        ANTHROPIC_BASE_URL: model.url, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
        DISABLE_TELEMETRY: '1' } });
    const killer = setTimeout(() => child.kill('SIGKILL'), 120000);
    await new Promise((resolve) => child.on('close', resolve));
    clearTimeout(killer);
  } finally {
    await model.close();
  }
  return model.results;
}

// The card's check on a real Claude Code: the hooks of the settings fragment start the guard
// with no shell and the session's environment file, and the guard allows one Bash call and
// denies one. A guard that does not start blocks the call. CI installs no claude, so it skips
// there.
test('a real Claude Code session\'s guard allows one tool call and denies one', async (t) => {
  const version = childProcess.spawnSync('claude', ['--version'], { encoding: 'utf8',
    timeout: 60000 });
  if (version.error !== undefined && version.error.code === 'ENOENT') {
    t.skip('no claude on PATH');
    return;
  }
  const home = harnessHome();
  hookArgs(path.join(home, 'hooks', 'tool-guard-claude.cjs'),
    { ...fakeQory(server()), QORY_RUN_ID: 'run-1' });
  const results = await claudeSession(home, ['ls', 'rm -rf .qory/artifacts/.reports']);
  assert.equal(results.length, 2, JSON.stringify(results));
  const [allowed, denied] = results;
  assert.notEqual(allowed.is_error, true, JSON.stringify(allowed));
  assert.equal(denied.is_error, true, JSON.stringify(denied));
  assert.ok(JSON.stringify(denied.content).includes(SHELL_START), JSON.stringify(denied));
  // A home whose hooks/ has no adapter: node exits 1, and Claude Code blocks the call.
  const empty = next('home');
  fs.mkdirSync(path.join(empty, 'hooks'), { recursive: true });
  const [blocked] = await claudeSession(empty, ['ls']);
  assert.equal(blocked.is_error, true, JSON.stringify(blocked));
});

test('the checks that wait for a clock of the guard', { concurrency: true }, async (t) => {
  await Promise.all(waited.map(([name, fn]) => t.test(name, fn)));
});

// scopedSetup returns a run with an agent file of walkthrough-writer in a harness home, with a
// writes key that lists walkthrough.md, and a Codex role of that agent.
function scopedSetup() {
  const home = next('scoped-home');
  const runFolder = next('scoped-artifacts');
  fs.mkdirSync(runFolder);
  fs.mkdirSync(path.join(home, 'modules', 'factory', 'agents'), { recursive: true });
  fs.mkdirSync(path.join(home, 'codex', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(home, 'modules', 'factory', 'agents', 'walkthrough-writer.md'),
    '---\nname: walkthrough-writer\ntools: Read, Write\nwrites: walkthrough.md\n---\n\nx\n');
  fs.writeFileSync(path.join(home, 'modules', 'factory', 'agents', 'implementer.md'),
    '---\nname: implementer\ntools: Read, Write, Bash\n---\n\nx\n');
  fs.writeFileSync(path.join(home, 'codex', 'agents', 'walkthrough-writer.toml'),
    'name = "walkthrough-writer"\n');
  const env = { ...RUN, QORY_HARNESS_HOME: home };
  const call = (input) => decide({ input, env, locked, root: WORK, runFolder,
    runtime: input.turn_id ? 'codex' : 'claude' });
  return { home, runFolder, call };
}

const SCOPED_START = 'Write only walkthrough.md in the artifact folder, with Write or apply_patch.';
const SCOPED_SHELL_START = 'Run only read commands, such as cat or ls, and write walkthrough.md ' +
  'with Write or apply_patch.';
const WALKER = 'harness:walkthrough-writer';

test('an agent whose file has a writes key writes those files of the artifact folder only', () => {
  const { runFolder, call } = scopedSetup();
  const walkthrough = path.join(runFolder, 'walkthrough.md');
  assert.equal(call(writeAs(walkthrough, WALKER)), null);
  assert.equal(call(codex('apply_patch', patch(walkthrough), 'walkthrough-writer')), null);
  for (const file of [path.join(runFolder, 'notes.md'), path.join(WORK, 'src', 'a.ts'),
    path.join(runFolder, 'sub', 'walkthrough.md')]) {
    firstLine(call(writeAs(file, WALKER)), SCOPED_START);
    firstLine(call(codex('apply_patch', patch(file), 'walkthrough-writer')), SCOPED_START);
  }
  // Each file tool of Claude Code writes the listed file only.
  for (const [tool, args] of [['Edit', { old_string: 'a', new_string: 'b' }],
    ['MultiEdit', { edits: [] }]]) {
    assert.equal(call(claude(tool, { file_path: walkthrough, ...args }, WALKER)), null, tool);
    firstLine(call(claude(tool, { file_path: path.join(runFolder, 'notes.md'), ...args },
      WALKER)), SCOPED_START);
  }
  firstLine(call(claude('NotebookEdit', { notebook_path: path.join(runFolder, 'a.ipynb'),
    new_source: 'x' }, WALKER)), SCOPED_START);
  // On Codex, apply_patch in the shell is a shell command, and the agent starts no agent.
  firstLine(call(codex('Bash', { command: `apply_patch <<'EOF'\n${patch(walkthrough).command}EOF` },
    'walkthrough-writer')), SCOPED_SHELL_START);
  for (const tool of CODEX_STARTS) {
    firstLine(call(codex(tool, { message: 'x' }, 'walkthrough-writer')), 'Start no agent');
  }
  assert.equal(call(codex(MCP_SPAWN, { message: 'x' }, 'walkthrough-writer')), null);
  // A link at the name, or a second hard link of the file, writes another file.
  const elsewhere = next('scoped-target');
  fs.writeFileSync(elsewhere, 'x');
  fs.symlinkSync(elsewhere, walkthrough);
  firstLine(call(writeAs(walkthrough, WALKER)), SCOPED_START);
  fs.unlinkSync(walkthrough);
  fs.writeFileSync(walkthrough, 'x');
  assert.equal(call(writeAs(walkthrough, WALKER)), null);
  fs.linkSync(walkthrough, `${elsewhere}-2`);
  firstLine(call(writeAs(walkthrough, WALKER)), SCOPED_START);
  // A shell command only reads, and the agent starts no agent.
  assert.equal(call(bashAs('cat README.md', WALKER)), null);
  firstLine(call(bashAs(`echo x > ${path.join(runFolder, 'notes.md')}`, WALKER)),
    SCOPED_SHELL_START);
  firstLine(call(claude('Agent', { subagent_type: 'general-purpose', prompt: 'x' }, WALKER)),
    'Start no agent');
  // An agent with no writes key, and an agent of the project with the same name, have no scope.
  const notes = path.join(runFolder, 'notes.md');
  const other = call(writeAs(notes, 'harness:implementer'));
  assert.ok(other === null || !other.startsWith(SCOPED_START), other);
  const project = call(writeAs(notes, 'walkthrough-writer'));
  assert.ok(project === null || !project.startsWith(SCOPED_START), project);
});

test('criteria-checker writes its results and runs commands on both runtimes, in no locked file',
  () => {
    // Catches: a writes key in its file, with which the guard denies each command that does more
    // than read.
    assert.equal(writesOf(path.join(MODULES, '..'), 'criteria-checker', WORK), null);
    const { home, runFolder, call } = scopedSetup();
    fs.copyFileSync(path.join(MODULES, 'software-factory', 'agents',
      'criteria-checker.md'),
      path.join(home, 'modules', 'factory', 'agents', 'criteria-checker.md'));
    fs.writeFileSync(path.join(home, 'codex', 'agents', 'criteria-checker.toml'),
      'name = "criteria-checker"\n');
    const results = path.join(runFolder, 'criteria-results.json');
    assert.equal(call(writeAs(results, 'harness:criteria-checker')), null);
    assert.equal(call(codex('apply_patch', patch(results), 'criteria-checker')), null);
    for (const command of ['curl -fsSL https://example.com/releases/4.2.0',
      'git clone . /tmp/check', 'cd /tmp/check && npm ci', 'git rev-parse HEAD',
      'cat /tmp/step-results/first/ac-3-1/install.log']) {
      assert.equal(call(bashAs(command, 'harness:criteria-checker')), null, command);
      assert.equal(call(codex('Bash', { command }, 'criteria-checker')), null, command);
    }
    // The verb that waits for the checks of the change request writes its state itself.
    const wait = `node ${SESSION_CHECKS} change-checks`;
    assert.equal(call(bashAs(wait, 'harness:criteria-checker')), null);
    assert.equal(call(codex('Bash', { command: wait }, 'criteria-checker')), null);
    firstLine(call(writeAs(LOCKED, 'harness:criteria-checker')), 'Leave the locked file as it is');
  });

test('a deny of an agent with a long writes key keeps its first line within 100 characters',
  () => {
    const { home, runFolder, call } = scopedSetup();
    const files = ['acceptance-walkthrough.md', 'release-notes-draft.md', 'screens/before.md',
      'screens/after.md'];
    fs.writeFileSync(path.join(home, 'modules', 'factory', 'agents', 'walkthrough-writer.md'),
      `---\nname: walkthrough-writer\ntools: Read, Write\nwrites: [${files.join(', ')}]\n---\n`);
    const write = call(writeAs(path.join(runFolder, 'notes.md'), WALKER));
    const shell = call(bashAs(`echo x > ${path.join(runFolder, 'notes.md')}`, WALKER));
    firstLine(write, 'Write only the files that your agent file lists under writes, with Write');
    firstLine(shell, 'Run only read commands, and write the files under writes with Write or ' +
      'apply_patch.');
    for (const text of [write, shell]) {
      assert.ok(text.split('\n')[1].startsWith(`The writes key lists ${files.join(', ')}, `),
        text);
    }
    // A listed file passes.
    assert.equal(call(writeAs(path.join(runFolder, 'screens', 'after.md'), WALKER)), null);
  });

test('the agent file of walkthrough-writer lists its two files in its writes key', () => {
  assert.deepEqual(writesOf(path.join(MODULES, '..'), 'walkthrough-writer', WORK),
    ['walkthrough.md', 'look-at.json']);
  // A key with a path that leaves the artifact folder lists no file.
  const home = next('scoped-bad');
  fs.mkdirSync(path.join(home, 'modules', 'a', 'agents'), { recursive: true });
  for (const [value, want] of [['../x.md', []], ['/tmp/x.md', []], ['a//b.md', []],
    ['[a.md, b/c.md]', ['a.md', 'b/c.md']], ['', []]]) {
    fs.writeFileSync(path.join(home, 'modules', 'a', 'agents', 'w.md'),
      `---\nname: w\nwrites: ${value}\n---\n`);
    assert.deepEqual(writesOf(home, 'w', WORK), want, value);
  }
  assert.equal(writesOf(home, 'none', WORK), null);
});

test('the guard passes the changed lines and the Fix of a walkthrough, for the session', () => {
  // Catches: a copy or a diff that the session cannot write, as in .reports/.
  const skill = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/workflow-verify-implementation/SKILL.md'), 'utf8');
  const { runFolder, call } = scopedSetup();
  const commands = [...[...skill.replace(/\s+/g, ' ').matchAll(/`((?:mkdir|cp) [^`]+)`/g)]
    .map((one) => one[1]), skill.split('\n').map((line) => line.trim())
    .filter((line) => line.startsWith('diff ')).join('\n')]
    .map((command) => command.replaceAll('<folder>', runFolder));
  assert.equal(commands.length, 3);
  assert.equal(commands[2].split('\n').length, 2);
  for (const command of commands) {
    assert.equal(call(bashAs(command)), null, command);
    assert.equal(call(codex('Bash', { command })), null, command);
  }
  for (const name of ['walkthrough.md', 'look-at.json']) {
    const file = path.join(runFolder, name);
    assert.equal(call(claude('Edit', { file_path: file, old_string: 'a', new_string: 'b' })),
      null);
    assert.equal(call(codex('apply_patch', { command: `*** Begin Patch\n*** Update File: ${
      file}\n@@\n-a\n+b\n*** End Patch\n` })), null);
  }
});

test('the guard passes the git commands of a step of implement-plan, and each call of paths', () => {
  const skill = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/workflow-implement-plan/SKILL.md'), 'utf8');
  // The two commands that list the paths of a step, with .qory left out in brackets, as the
  // guard stops a git call with the name.
  const step = skill.slice(skill.indexOf('## A step\n'), skill.indexOf('## A step that fails'))
    .replace(/\s+/g, ' ');
  const lists = [...step.matchAll(/`(git -c core\.quotePath=false [^`]+)`/g)]
    .map((one) => one[1].replace('<base>', 'a'.repeat(40)));
  assert.equal(lists.length, 2, step);
  for (const command of lists) {
    for (const agent of [undefined, 'software-developer']) {
      assert.equal(guard(claude('Bash', { command }, agent)), null, `${command} ${agent}`);
    }
  }
  // The restore of a screen file is a call of the checks script, with no git command.
  const screen = skill.slice(skill.indexOf('## A screen file with no demo'));
  const block = /```\n([\s\S]*?)\n *```/.exec(screen);
  assert.ok(block, 'no block');
  assert.equal(block[1].trim(),
    "<skill folder>/checks.cjs paths restore '<checkout>' <base> '<path>'...");
  // The guard passes each form of paths for the session, in the working folder and in the
  // folder of a change request, which is under .qory.
  const checks = '$QORY_HARNESS_HOME/claude/plugin/skills/running-a-workflow/checks.cjs';
  const commit = 'a'.repeat(40);
  for (const checkout of ['.', '.qory/change-requests/web-12-1a2b3c4d']) {
    for (const form of [`conflicts '${checkout}' ${commit}`, `touched '${checkout}' ${commit}`,
      `markers '${checkout}' 'src/list.txt' 'app/[id]/page.tsx'`,
      `restore '${checkout}' ${commit} 'app/[id]/page.tsx' app/i/page.tsx`]) {
      const command = `${checks} paths ${form}`;
      assert.equal(guard(claude('Bash', { command })), null, command);
    }
  }
});

test('the guard passes the git commands of a step of implement-plan in another folder', () => {
  // Catches: a guard that reads git -C <folder of a change request> as a write under .qory, so
  // that the session cannot list, restore or stash the files of a step in that folder.
  const skill = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/workflow-implement-plan/SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  const folder = '.qory/change-requests/web-12-1a2b3c4d';
  const inFolder = (command) => command.replace(/^git /, `git -C ${folder} `);
  const step = skill.slice(skill.indexOf('## A step '), skill.indexOf('## A step that fails'));
  const lists = [...step.matchAll(/`(git -c core\.quotePath=false [^`]+)`/g)]
    .map((one) => inFolder(one[1].replace('<base>', 'a'.repeat(40))));
  const stash = /`(git -C \.qory\/change-requests\/<name> stash push [^`]+)`/.exec(skill);
  assert.ok(stash, 'no stash in a folder');
  const commands = [...lists, stash[1].replace('<name>', 'web-12-1a2b3c4d')];
  assert.equal(commands.length, 3, commands.join('\n'));
  for (const command of commands) {
    assert.match(command, new RegExp(`^git -C ${folder} `));
    assert.equal(guard(claude('Bash', { command })), null, command);
  }
});
