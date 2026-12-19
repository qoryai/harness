// The parser plugin of shell: the dump of a .sh or .bash file in comment mode. bash reads the
// file as the body of a function and `declare -f` prints that body from its parse tree, which
// has no comments. Nothing of the file runs. The shell is restricted (-r), has an empty PATH and
// an empty working folder, and a DEBUG trap with extdebug skips every command but the final
// `declare -f`. The trap has no command word, so no function that the file defines can replace
// a command of the trap. A function definition does not fire the trap, and a definition runs
// nothing, so a file that closes the wrapper and defines `echo` or `declare` runs nothing
// either. A last line `: <random>` in the body shows that the file left the wrapper open: a dump
// without that line fails the file. A directive is a shebang on line 1 and each line with
// "shellcheck". bash is /bin/bash, which every workspace has, at version 5.0 or later, a file
// that only root can change.
'use strict';

const crypto = require('node:crypto');

// The words of a line of shell that a linter or a scanner reads: the line is code.
const SHELL_DIRECTIVE = new RegExp(['shellcheck', 'shfmt', 'nosemgrep', 'nosec', 'nosonar', 'lgtm',
  'codeql', 'gitleaks', String.raw`allowlist\s+secret`, 'snyk', 'trufflehog', 'detect-secrets',
  'noqa', 'bandit',
  String.raw`\b(?:ignor|skip|disabl|suppress|allowlist|nolint|noinspection|nosec|nocheck)\w*`,
  String.raw`formatter:\s*(?:off|on)`].join('|'), 'iu');

// dump returns { dump } for the bytes of a shell file, or { problem, out, closes } with out what
// bash printed, where closes is true when the file closes the function wrapper. run runs bash
// in an empty folder with the files that it is given.
function dump({ bytes, run, helpers }) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { problem: 'it is not UTF-8' };
  }
  if (text.includes('\0')) return { problem: 'it has a NUL byte' };
  const name = `__proof_${crypto.randomBytes(8).toString('hex')}`;
  const last = `proof_end_${crypto.randomBytes(8).toString('hex')}`;
  const program = 'shopt -s extdebug extglob\nset -T\n' +
    `trap '[[ $BASH_COMMAND == "declare -f ${name}" ]]' DEBUG\n` +
    `${name}() {\n${text}\n: ${last}\n}\ndeclare -f ${name}\n`;
  const ran = run((folder) => ['--norc', '--noprofile', '-r', `${folder}/wrapper.sh`],
    { files: { 'wrapper.sh': program } });
  if (ran.problem) return { problem: ran.problem };
  const tail = `    : ${last}\n}\n`;
  const names = [name, last];
  const fail = (problem, extra) => ({ problem, out: ran.out, ...extra });
  if (!ran.out.startsWith(`${name} () `)) {
    return fail(`parse error: ${helpers.firstLine(ran.err, names) || `bash exit ${ran.status}`}`);
  }
  if (!ran.out.endsWith(tail)) {
    return fail('it closes the function wrapper of the proof, with an unmatched "}"',
      { closes: true });
  }
  // Only one function is dumped, and the body ends with the last line of the wrapper.
  const body = `${ran.out.slice(name.length, ran.out.length - tail.length)}}\n`;
  const out = body.split('\n').map((line) => `BASH ${line}`);
  const lines = text.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
  if (lines.length && lines[0].startsWith('#!')) out.push(`DIRECTIVE shebang ${lines[0]}`);
  for (const line of lines) {
    if (SHELL_DIRECTIVE.test(line)) out.push(`DIRECTIVE ${line.trim()}`);
  }
  // The layout leaves out each comment but a directive and the shebang.
  const kept = helpers.shellComments(text).filter(([start, end]) =>
    !(start === 0 && text[1] === '!') && !SHELL_DIRECTIVE.test(text.slice(start, end)));
  out.push(`LAYOUT ${JSON.stringify(helpers.layout(text, kept))}`);
  return { dump: out.join('\n') };
}

module.exports = {
  id: 'sh',
  extensions: { '.sh': 'sh', '.bash': 'sh' },
  modes: ['comment'],
  needs: { program: { command: '/bin/bash', version: '5.0',
    versionArgs: ['-c', 'echo "${BASH_VERSINFO[0]}.${BASH_VERSINFO[1]}"'] } },
  kindData: {},
  validate: () => null,
  dump,
};
