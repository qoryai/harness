// The hook commands that the settings fragments of the modules register, and the checks of
// scripts/check.sh on them: each shell command parses with sh and bash and passes shellcheck,
// each command with args names its program by an absolute path, and each command runs a file
// of the hooks/ folders of the modules that passes `node --check`.
//
// Usage: node scripts/hook-commands.js [MODULE_DIR]
// MODULE_DIR is a folder with settings/ and hooks/; the default is each folder of modules/. A
// fragment is each file settings/<runtime>/<file> of a module. The script
// prints one line per finding to stderr and exits 1 on a finding. The checks need no package.
// Without shellcheck on the PATH, the script skips shellcheck with a message and exits 0,
// unless the environment variable CI is set: GitHub Actions sets it, and there a missing
// shellcheck is a finding.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// The folder of the modules.
const MODULES = path.join(__dirname, '..', 'modules');

// hookCommands returns each command that a fragment under dir (a settings/ folder) registers as
// a hook, as { file, command }, or { file, command, args } for a command that the runtime
// starts with no shell, where file is the path of the fragment below dir: each file of each
// folder <runtime>/ of dir, or link to a folder, as qory reads it, whose name does not start
// with a dot. A fragment whose name ends in
// .toml registers a command as a line `command = "..."`, and a TOML basic string reads as a
// JSON string. Any other fragment is JSON, whose member hooks names a shell command `command`
// or, on Copilot CLI, `bash`. The path of each fragment that cannot be read so goes to
// unreadable, when it is given.
function hookCommands(dir, unreadable = []) {
  const found = [];
  const walk = (file, value, into) => {
    if (Array.isArray(value)) value.forEach((one) => walk(file, one, into));
    else if (value !== null && typeof value === 'object') {
      if (typeof value.command === 'string' && Array.isArray(value.args)) {
        into.push({ file, command: value.command, args: value.args });
        return;
      }
      for (const [key, one] of Object.entries(value)) {
        if (typeof one === 'string' && (key === 'command' || key === 'bash')) {
          into.push({ file, command: one });
        } else walk(file, one, into);
      }
    }
  };
  const isFolder = (folder) => {
    try {
      return fs.statSync(folder).isDirectory();
    } catch {
      return false;
    }
  };
  const runtimes = fs.readdirSync(dir)
    .filter((name) => !name.startsWith('.') && isFolder(path.join(dir, name))).sort();
  for (const runtime of runtimes) {
    const entries = fs.readdirSync(path.join(dir, runtime), { withFileTypes: true })
      .filter((one) => !one.name.startsWith('.')).sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const entry of entries) {
      const file = `${runtime}/${entry.name}`;
      const commands = [];
      try {
        if (!entry.isFile()) throw new Error('no file');
        const text = fs.readFileSync(path.join(dir, file), 'utf8');
        if (entry.name.endsWith('.toml')) {
          for (const [, quoted] of text.matchAll(/^command = (".*")$/gm)) {
            commands.push({ file, command: JSON.parse(quoted) });
          }
        } else walk(file, JSON.parse(text).hooks, commands);
      } catch {
        unreadable.push(file);
        continue;
      }
      found.push(...commands);
    }
  }
  return found;
}

// run starts a program and returns { status, text } with the output of both streams. A
// program that cannot start has status null and text with the error.
function run(program, args, input) {
  const ran = childProcess.spawnSync(program, args, { input, encoding: 'utf8', timeout: 60000,
    killSignal: 'SIGKILL' });
  if (ran.error !== undefined) return { status: null, text: String(ran.error) };
  return { status: ran.status, text: `${ran.stdout}${ran.stderr}`.trim() };
}

// hasShellcheck reports whether shellcheck starts.
function hasShellcheck() {
  return run('shellcheck', ['--version']).status === 0;
}

// checkCommands returns one finding string for each failed check of the shell commands: sh -n,
// bash -n, shellcheck -s sh and shellcheck -s bash on each. Each command goes to a file of a
// scratch folder that this function removes.
function checkCommands(commands, { shellcheck }) {
  const findings = [];
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-commands-'));
  try {
    commands.forEach(({ file, command }, index) => {
      const name = `${file} #${index + 1}`;
      const script = path.join(scratch, `${index + 1}.sh`);
      fs.writeFileSync(script, `${command}\n`);
      const checks = [['sh', ['-n', script]], ['bash', ['-n', script]]];
      if (shellcheck) {
        checks.push(['shellcheck', ['-s', 'sh', script]], ['shellcheck', ['-s', 'bash', script]]);
      }
      for (const [program, args] of checks) {
        const ran = run(program, args);
        if (ran.status !== 0) {
          const label = `${program} ${args.slice(0, -1).join(' ')}`.trim();
          findings.push(`${name}: ${label} fails.\n${ran.text.split(script).join('<command>')}`);
        }
      }
    });
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  return findings;
}

// checkHookFiles returns one finding string for each file of the folder hooksDirs, or of the
// folders of that list, with the extension .cjs that fails `node --check`, and for each file
// that a command runs from hooks/ and that is missing in all of them: the compose puts the
// hooks of every module in one folder hooks/. With more than one folder, a finding names the
// module of its file.
function checkHookFiles(hooksDirs, commands) {
  const dirs = [].concat(hooksDirs);
  const findings = [];
  const listed = dirs.map((dir) => fs.readdirSync(dir).filter((one) => one.endsWith('.cjs'))
    .sort());
  const files = new Set(listed.flat());
  for (const { file, command, args } of commands) {
    const names = args
      ? args.map((arg) => /\/hooks\/([A-Za-z0-9._-]+)$/.exec(arg)).filter(Boolean)
      : [...command.matchAll(/\/hooks\/([A-Za-z0-9._-]+)"/g)];
    for (const [, name] of names) {
      if (!files.has(name)) findings.push(`${file}: the command runs hooks/${name}, which is missing.`);
    }
  }
  dirs.forEach((dir, at) => {
    const shown = dirs.length > 1 ? `${path.basename(path.dirname(dir))}/hooks` : 'hooks';
    for (const name of listed[at]) {
      const ran = run(process.execPath, ['--check', path.join(dir, name)]);
      if (ran.status !== 0) findings.push(`${shown}/${name}: node --check fails.\n${ran.text}`);
    }
  });
  return findings;
}

// The reserved words of the shell: no function replaces them.
const RESERVED = new Set(['case', 'esac', 'if', 'then', 'else', 'elif', 'fi', 'for', 'while',
  'until', 'do', 'done', '!', '{', '}']);
// The shell of a fallback that starts with no variable of the environment, so that no function
// of the environment reaches it: its quoted text may name a command without a path.
const CLEAN_SHELL = /\/usr\/bin\/env -i (?:[A-Za-z_][A-Za-z0-9_]*=\S+ )*\/bin\/sh -c '[^']*'/g;

// checkCommandNames returns one finding string for each command of a hook that names its
// program with no /, as [, test, echo or exit: bash runs a function of its environment, such
// as BASH_FUNC_echo%%, in place of such a command, and a function can skip the guard. A
// command starts with a path, as /usr/bin/env, or is a reserved word, such as case. A word that
// sets a variable before the command, as X=/a in X=/a echo, is no command name. The text that
// CLEAN_SHELL runs is no command of the hook.
function checkCommandNames(commands) {
  const findings = [];
  for (const { file, command } of commands) {
    const text = command.replace(CLEAN_SHELL, '/bin/sh');
    for (const piece of text.split(/;;|&&|\|\||[;|\n()]|(?<![<>])&/)) {
      const words = piece.trim().split(/\s+/).filter(Boolean);
      if (words[0] === 'case') continue;
      while (words.length && (RESERVED.has(words[0]) ||
        /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0]))) words.shift();
      if (words.length && !words[0].includes('/') && !/^['"*]*$/.test(words[0])) {
        findings.push(`${file}: name the command ${words[0]} by its path, or use case.\n` +
          'bash runs a function of the environment, such as BASH_FUNC_echo%%, in place of a ' +
          'command with no /, and the function can skip the guard.');
      }
    }
  }
  return findings;
}

// checkExec returns one finding string for each command with args, which the runtime starts
// with no shell, whose program is no absolute path or whose args are not all strings.
function checkExec(commands) {
  const findings = [];
  for (const { file, command, args } of commands) {
    if (!path.isAbsolute(command)) {
      findings.push(`${file}: name the program ${command} by its absolute path.`);
    }
    if (!args.every((arg) => typeof arg === 'string')) {
      findings.push(`${file}: make each element of args of ${command} a string.`);
    }
  }
  return findings;
}

// check runs every check on folders, a module folder or a list of them, and returns
// { commands, findings, skipped }, where skipped is the text of a check that did not run, or
// ''. With more than one folder, the file of a command starts with its module and settings/. A
// missing shellcheck is a finding when required is true.
function check(folders, { required }) {
  const dirs = [].concat(folders);
  const has = (dir, name) => fs.existsSync(path.join(dir, name));
  const shown = (dir, file) => (dirs.length > 1 ? `${path.basename(dir)}/settings/${file}` : file);
  const unreadable = [];
  const commands = dirs.filter((dir) => has(dir, 'settings')).flatMap((dir) => {
    const bad = [];
    const found = hookCommands(path.join(dir, 'settings'), bad);
    unreadable.push(...bad.map((file) => shown(dir, file)));
    return found.map((one) => ({ ...one, file: shown(dir, one.file) }));
  });
  const hooksDirs = dirs.filter((dir) => has(dir, 'hooks')).map((dir) => path.join(dir, 'hooks'));
  const findings = unreadable.map((file) => `${file}: not a JSON or TOML file of hooks.`);
  let skipped = '';
  const shellcheck = hasShellcheck();
  if (!shellcheck) {
    const text = 'shellcheck is not installed. Install it, for example with `apt-get install shellcheck` or `brew install shellcheck`.';
    if (required) findings.push(text);
    else skipped = `${text} The shellcheck checks did not run.`;
  }
  const shell = commands.filter((one) => !one.args);
  findings.push(...checkCommands(shell, { shellcheck }));
  findings.push(...checkExec(commands.filter((one) => one.args)));
  findings.push(...checkHookFiles(hooksDirs, commands));
  findings.push(...checkCommandNames(shell));
  return { commands, findings, skipped };
}

function main(argv) {
  const folders = argv[0] ? [argv[0]] : fs.readdirSync(MODULES).sort()
    .map((name) => path.join(MODULES, name))
    .filter((dir) => fs.statSync(dir).isDirectory());
  const { commands, findings, skipped } = check(folders, { required: Boolean(process.env.CI) });
  if (skipped !== '') process.stderr.write(`SKIP  ${skipped}\n`);
  for (const finding of findings) process.stderr.write(`${finding}\n`);
  if (findings.length > 0) return 1;
  process.stdout.write(`${commands.length} hook commands pass the checks.\n`);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { hookCommands, checkCommands, checkHookFiles, checkCommandNames, checkExec,
  check, hasShellcheck };
