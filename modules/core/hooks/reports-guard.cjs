// The part of the guard of .reports/*.json that the entry files for Gemini CLI, Cursor and
// Copilot CLI share. Only checks.cjs writes the JSON files under .reports/ of the artifact
// folder: the report checks, the start counts and the count of failed end checks. On Claude
// Code and Codex, tool-guard.cjs runs decide for each call; the other runtimes run
// reports-guard-<runtime>.cjs before each tool call.
//
// In a run, when QORY_RUN_ID is set, decide denies:
// - a write, edit or delete of a file whose path is under a folder .reports and ends in
//   .json, or whose name has .json.lock: the locks of checks.cjs starts and report and their
//   .break files; in any argument of the tool except the text that it writes, also in a header
//   line of a patch;
// - a write, edit or delete of a file named .env, such as .gemini/.env, and a shell command in
//   which a word is .env, or becomes .env when the shell removes quotes and backslashes. Gemini
//   CLI loads .env into its environment, and a hook inherits it, so a variable in it such as
//   BASH_ENV changes the hook. .env.example passes;
// - a shell command that writes into a folder .reports, and one with .reports in its text and
//   a command whose writes the guard cannot read, such as python3 -c or a script, as
//   writesInto of tool-guard.cjs reads a write of a locked file, on every runtime. Plain reads
//   such as cat, jq and ls pass, and so does checks.cjs of the harness with other commands before
//   or after it: the first word, after node, is a path to checks.cjs, or to a copy with the
//   same bytes, also with a variable at its start that the call sets, as callStart reads it. A
//   call with a name of MOVES has no such word. A redirect from checks.cjs into .reports is a
//   write. decide reads that file only if it has the size of checks.cjs, and denies a first
//   word that is a device, a pipe or a socket.
// decide reads the text of a call and runs no shell, so a name that a glob, braces, a ~, a
// variable or a script builds passes. A hook has 10 s: from 8 s after the start of the hook
// process, safeDecide denies each call without reading it, and a hook process denies the call
// that takes its size past 8 MiB, before it reads any text: the size is the length of each
// string, the length of each key plus 16 for each entry of an object, 8 for each item of an
// array. In a run, a child process, with no NODE_OPTIONS in its environment, reads stdin and
// stops at 16 MiB + 1 byte, so the entry files deny an input of more than 16 MiB before they
// parse it, an input that does not end by 8 s with the 8 s deny, and an input that is not a
// JSON object. The entry files of Gemini CLI, Cursor and Copilot CLI call
// safeDecide, which denies a call for which decide throws. A guard that runs past the timeout
// of its hook lets the command run on Cursor and Copilot CLI. Outside a run decide denies
// nothing, as checks.cjs end checks nothing there.
//
// The entry file lies at <home>/hooks/, and checks.cjs at
// <home>/modules/core/skills/running-a-workflow/checks.cjs, as end-gate.cjs lists.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

// The keys of a write tool's arguments that contain the text it writes, not a path.
const TEXT_KEYS = new Set(['content', 'contents', 'file_text', 'new_string', 'old_string',
  'new_str', 'old_str', 'new_source', 'instruction', 'description']);
// The u flag with i folds letters as a disk that ignores case does: U+017F (long s) is s and
// U+212A (Kelvin sign) is k, so .reportſ/ is .reports/ and .json.locK is .json.lock.
// foldCase returns text as a disk that ignores case compares names, as APFS on macOS does: each
// letter in one case, U+017F (long s) as s, ß and U+1E9E as ss, the ligature U+FB06 as st, and
// an accented letter in its composed or decomposed form as one name. U+0131 (dotless i) stays,
// as that disk keeps it apart from i. On an APFS volume, 5,855 names compared as foldCase reads
// them. Only the compare uses the result, as its length can differ from that of text.
const ONCE = (one) => one.toUpperCase().toLowerCase();
const foldCase = (text) => (/^[\x00-\x7f]*$/.test(text) ? text.toLowerCase()
  : Array.from(text.normalize('NFD'), (one) => (one === '\u0131' ? one : ONCE(ONCE(one))))
    .join('').normalize('NFD'));
// The start of a path under a folder .reports, in a word of a text: at its start or after /, =
// or :.
const REPORTS_START = /(?:^|[/=:])\.reports\//iu;
// A word of a text: a run of characters that are no white space, ' or ".
const WORD = /[^\s'"]+/g;

// pathJson reports whether the path full is under a folder .reports and ends in .json, or has
// .json.lock in its name. It reads full as one path, so a space in it splits nothing.
function pathJson(full) {
  if (!REPORTS_START.test(full)) return false;
  const name = full.slice(full.lastIndexOf('/') + 1);
  return /\.json$/iu.test(name) || /\.json\.lock/iu.test(name);
}

// envName reports whether the path full ends in a part named .env. Gemini CLI loads that file,
// in the project and in .gemini/, into its environment, and a hook inherits it.
function envName(full) {
  return /^\.env$/iu.test(full.slice(full.lastIndexOf('/') + 1));
}

// reportsJson reports whether text has a path under a folder .reports that ends in .json, or
// whose name has .json.lock, alone or inside a patch. It reads each word once, and returns
// false for a value that is no string.
function reportsJson(text) {
  if (typeof text !== 'string') return false;
  for (const [word] of text.matchAll(WORD)) {
    if (pathJson(word)) return true;
  }
  return false;
}

// envWord reports whether text names a path that ends in a part named .env, and returns false
// for a value that is no string. A text with one line is read by its words, as a list of paths.
// A text with more lines is a patch: only its header lines name paths, so that a line `.env` of
// a patch of .gitignore passes. decide reads the headers of Codex (`*** Add File: <path>`) by
// line; this reads the `--- a/<path>` and `+++ b/<path>` header lines of a patch in the form
// that the program `patch` reads.
// The guards of Gemini CLI, Cursor and Copilot CLI call it. The Codex tool guard passes only
// the Codex headers: Codex rejects a patch in the form of `patch` and writes nothing.
function envWord(text) {
  if (typeof text !== 'string') return false;
  if (!PATCH_BREAK.test(text.trim())) {
    for (const [word] of text.matchAll(WORD)) {
      if (envName(word)) return true;
    }
    return false;
  }
  for (const line of text.split(PATCH_BREAK)) {
    const header = /^(?:\+\+\+|---) (.*)$/.exec(line);
    if (header !== null && envName(header[1].trim().split('\t')[0])) return true;
  }
  return false;
}

// Each line break of that set. Codex splits a patch at line feeds only, but a tool may split at
// each of them, so the guard reads a patch both ways.
const PATCH_BREAK = /[\n\v\f\r\u0085\u2028\u2029]/;
// The start of a line of a Codex patch that adds, changes, deletes or moves to a file.
const PATCH_HEADER = /^\*\*\* (?:Add File|Update File|Delete File|Move to): ?/;

// The folder .reports in a shell command.
// A \ at the end of the command or word is dropped by the shell, so `.reports\` is .reports.
const REPORTS = /\.reports(?:[/\s'"`;|&)]|\\?$)/iu;
// The file .env in a word of a shell command: .env as a whole path part, so that .env.example, .envrc,
// .venv and process.env pass, and a * ? [ or { after it makes a glob, which is no .env.
// shortcut: no glob, braces or variable that build the name .env are read; read them when a run
// needs it.
const ENV_FILE = /(?<![\w.-])\.env(?![\w.*?[{-])/iu;
// A part of a shell command that runs a second command or redirects one.
const CONTROL = /[;&|<>`\n\r]|\$\(/;

// The first line of each deny starts with what to do and has at most 100 characters.
const WRITE_REASON = 'Write no file under .reports/ that ends in .json or has .json.lock in ' +
  'its name.\nOnly checks.cjs writes these files, which contain the report checks, the ' +
  'counts of the run and the locks of the counts.';
// The deny of a write to .env, the file that Gemini CLI loads into the environment of its hooks.
const ENV_REASON = 'Write no file named .env, such as .gemini/.env.\nGemini CLI loads .env into ' +
  'the environment of its hooks, where a variable such as BASH_ENV changes what a hook runs.';
// The deny of a shell command with the word .env; the second line contains the word.
const ENV_SHELL_REASON = 'Name no .env file in the command, such as .gemini/.env.\nGemini CLI ' +
  'loads .env into the environment of its hooks, where a variable such as BASH_ENV changes ' +
  'what a hook runs.';
// The first line of a deny for a command whose first word is a device, a pipe or a socket; the
// second line contains that word.
const SPECIAL_REASON = 'Start the command with a program or a script, not a device, pipe or socket.\n';
// The denies of a shell command that writes into .reports/ with the program tool, or with a
// redirect, and of one that names .reports/ with a program whose writes the guard cannot read.
const shellWriteReason = (tool) => `This command writes into .reports/ with ${tool}; write ` +
  'files there with your file tool.';
// With no tool, the opaque line names no program.
const shellOpaqueReason = (tool) => `${tool || 'This command'} can write files the guard ` +
  'cannot read; read .reports/ with cat or jq.';
// The deny of a checks.cjs when the guard cannot tell that it is the file of the harness.
const CHECKS_REASON = 'Call checks.cjs alone, by the full path of your running-a-workflow ' +
  'skill folder.';

// strings returns each [key, text] of value: each string in it, with the key it is under. It
// walks a list, not a recursion: a call nested 3,000 levels deep overflowed the call stack.
function strings(value) {
  const out = [];
  const stack = [['', value]];
  while (stack.length > 0) {
    const [key, one] = stack.pop();
    if (typeof one === 'string') {
      out.push([key, one]);
    } else if (Array.isArray(one)) {
      for (let at = one.length - 1; at >= 0; at -= 1) stack.push([key, one[at]]);
    } else if (one !== null && typeof one === 'object') {
      const entries = Object.entries(one);
      for (let at = entries.length - 1; at >= 0; at -= 1) stack.push(entries[at]);
    }
  }
  return out;
}

const realPath = (file) => {
  try {
    return fs.realpathSync(file);
  } catch {
    return null;
  }
};

// withoutRedirect returns command without its white space at both ends and without a ` 2>&1`
// at its end, with the white space before it. The regular expression that it replaced took time
// in the square of a run of white space.
function withoutRedirect(command) {
  const text = command.trim();
  if (!text.endsWith('2>&1')) return text;
  let end = text.length - '2>&1'.length;
  while (end > 0 && /\s/.test(text[end - 1])) end--;
  return end < text.length - '2>&1'.length ? text.slice(0, end) : text;
}

// A character of the first word of a command that the shell expands or reads as more than a
// path, after the quotes around the word and the $QORY_HARNESS_HOME or ~ at its start: a $,
// as in ${x:=a}, a backtick, a glob character, a brace, a parenthesis, a backslash or a quote.
const EXPANDS = /[$`*?[\]{}()\\'"]/;
// An expansion in the other words that can set a variable or run arithmetic, which can change
// what node runs: ${ with more than a name in it, as in ${x:=a} or ${y:x}, and $[, outside
// single quotes; and a parenthesis outside quotes, as zsh runs a command for =(ls) and for the
// qualifier *(e:ls:). A quoted ( is text, as in ".reports/a (1).md".
const SETS = /\$\{(?![A-Za-z_][A-Za-z0-9_]*\})|\$\[/;
const GROUPS = /[()]/;

// unquoted returns command without the text that quotes keep from the shell: each single-quoted
// text, and, with double, each double-quoted text too, with the quotes; and each character
// that a backslash escapes outside single quotes, with the backslash. A quote with no end
// keeps the rest of command. One replace keeps the work linear in the length of command.
function unquoted(command, double) {
  return command.replace(/\\[\s\S]?|'[^']*'?|"((?:[^"\\]|\\[\s\S]?)*)"?/g,
    (all, inner) => (all[0] === '"' && !double ? inner : ''));
}

// A command at the start of a call that only sets a NAME of one letter to a plain absolute path.
// A shell sets no such name itself, as it does OLDPWD.
const SETTING = /[ \t\n]*([A-Za-z])=(\/[\w./+-]*)[ \t]*(?:;|&&|\n)/gy;
// The names that decide which file or which node runs, in a text of bareText.
const MOVES = /\b(?:PATH|HOME|QORY_HARNESS_HOME|NODE_OPTIONS)\b|\bpath\+?=/;
// IFS, which splits a value, and a shell, which does not have the variables of the call.
const LOSES = /\bIFS\b|(?<![\w.-])(?:ba|da|z)?sh(?![\w.-])/;
// A character by which a word can become a name that the text does not show, as in $'\x53',
// {R..T} and the wildcards, of which ^, # and ( are those of zsh.
const HIDES = /[$`\\*?[{^#(]/;
// bareText returns text without quotes, backslashes and each $NAME and ${NAME}, so that a name
// in it stands there in a way that can set it.
const bareText = (text) => text.replace(/\\\n|\$\{\w+\}|\$\w+|['"\\]/g, '');

// callStart returns { vars, rest } for command, the text of a whole call: rest is command after
// the commands of SETTING at its start, up to a NAME that env has, and vars the path of each
// NAME that they set and that bareText of rest does not have. vars is empty with a word of LOSES
// there, or a character of HIDES outside $? and the $NAME and ${NAME} of vars. vars is null with
// a name of MOVES: the guard cannot tell which file or node runs.
function callStart(command, env) {
  const vars = new Map();
  let at = 0;
  for (const [text, name, value] of command.matchAll(SETTING)) {
    if (Object.hasOwn(env, name)) break;
    vars.set(name, value);
    at += text.length;
  }
  const rest = command.slice(at);
  const bare = bareText(rest);
  if (MOVES.test(bare)) return { vars: null, rest };
  const left = rest.replace(/\$(?:\?|(\w+)|\{(\w+)\})/g, (all, name, braced) =>
    (all === '$?' || vars.has(name || braced) ? '' : all));
  if (HIDES.test(left) || LOSES.test(bare)) vars.clear();
  for (const [name] of bare.matchAll(/\w+/g)) vars.delete(name);
  return { vars, rest };
}

// checksWord returns the first word of command, after node, as an absolute path with a leading
// quote, $QORY_HARNESS_HOME, ~ or $NAME of vars, as callStart returns them, resolved, when the
// command has no ; & | < > ` $( or line break other than a 2>&1 at its end, its first word has
// no other character of EXPANDS, and its other words have no expansion of SETS and no
// parenthesis of GROUPS, as unquoted reads them; else null.
function checksWord(command, env, vars = new Map()) {
  const rest = withoutRedirect(command);
  if (CONTROL.test(rest) || SETS.test(unquoted(rest, false)) ||
    GROUPS.test(unquoted(rest, true))) return null;
  const words = rest.split(/\s+/);
  if (words[0] === 'node') words.shift();
  const bare = (words[0] || '')
    .replace(/^("?)\$(?:(\w+)|\{(\w+)\})(?=\/|"?$)/, (all, quote, name, braced) =>
      (vars.has(name || braced) ? quote + vars.get(name || braced) : all))
    .replace(/^(['"])(.*)\1$/, '$2');
  const start = /^(?:\$(?:QORY_HARNESS_HOME|\{QORY_HARNESS_HOME\})|~)(?=\/)/;
  if (EXPANDS.test(bare.replace(start, ''))) return null;
  const first = bare
    .replace(/^\$(QORY_HARNESS_HOME|\{QORY_HARNESS_HOME\})(?=\/)/, env.QORY_HARNESS_HOME || '\0')
    .replace(/^~(?=\/)/, env.HOME || '\0');
  return path.isAbsolute(first) && !first.includes('\0') ? first : null;
}

// sameFile reports whether the file real has the bytes of the file checks. It reads real only
// if it is a regular file of the size of checks, and then at most one byte more than that:
// /dev/zero has no end, and a FIFO blocks the read. Another process may replace real with a
// FIFO between the stat of its path and the open, so the open does not block (O_NONBLOCK) and
// the type and size come from the open file (fstat), not from the path.
function sameFile(real, checks) {
  const want = fs.statSync(checks);
  const have = fs.statSync(real);
  if (!have.isFile() || have.size !== want.size) return false;
  const fd = fs.openSync(real, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
  try {
    const open = fs.fstatSync(fd);
    if (!open.isFile() || open.size !== want.size) return false;
    const bytes = Buffer.alloc(want.size + 1);
    return bytes.subarray(0, fs.readSync(fd, bytes, 0, bytes.length, 0))
      .equals(fs.readFileSync(checks));
  } finally {
    fs.closeSync(fd);
  }
}

// runsChecks reports whether command, a whole call, runs the checks.cjs next to script and,
// before it, only the commands of callStart; with name, the file of that name in the same
// folder, such as versions.cjs. With vars, as callStart returns them for the call, command is
// one command of the call and runs that file alone.
function runsChecks(command, env, script, name = 'checks.cjs', vars = undefined) {
  const call = vars === undefined ? callStart(command, env) : { vars, rest: command };
  const first = call.vars && checksWord(call.rest, env, call.vars);
  if (first === null) return false;
  const checks = path.join(path.resolve(path.dirname(script), '..'), 'modules',
    'core', 'skills', 'running-a-workflow', name);
  const real = realPath(first);
  if (real === null) return false;
  if (real === realPath(checks)) return true;
  // A compose with copies in place of links writes checks.cjs more than once.
  try {
    return sameFile(real, checks);
  } catch {
    return false;
  }
}

// notProgram returns the second line of a deny when the first word of command is a path to a
// device, a pipe or a socket. For a file, a folder and a path that is not there, it returns null.
function notProgram(command, env) {
  const first = checksWord(command, env);
  if (first === null) return null;
  let info;
  try {
    info = fs.statSync(first);
  } catch {
    return null;
  }
  return info.isFile() || info.isDirectory() ? null
    : `The first word of the command is ${short(first)}, which is no program.`;
}

// The character of each escape of a $'...' quote, after the backslash, other than the
// numbers \NNN, \xHH, \uHHHH and \UHHHHHHHH and the control character \cX.
const ANSI = { a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t',
  v: '\v', '\\': '\\', "'": "'", '"': '"', '?': '?' };
const ANSI_NUMBER = [[/^[0-7]{1,3}/, 8], [/^x[0-9a-fA-F]{1,2}/, 16],
  [/^u[0-9a-fA-F]{1,4}/, 16], [/^U[0-9a-fA-F]{1,8}/, 16]];

// ansi returns [text, end] for the $'...' quote whose $ is at start of command: text is the
// quote with its escapes decoded, and end is the index of its closing quote.
function ansi(command, start) {
  let text = '';
  let i = start + 2;
  for (; i < command.length && command[i] !== "'"; i += 1) {
    if (command[i] !== '\\' || i + 1 === command.length) {
      text += command[i];
      continue;
    }
    const rest = command.slice(i + 1);
    const number = ANSI_NUMBER.map(([re, base]) => [re.exec(rest), base])
      .find(([found]) => found !== null);
    if (number !== undefined) {
      const [[digits], base] = number;
      const code = parseInt(base === 8 ? digits : digits.slice(1), base);
      text += code <= 0x10ffff ? String.fromCodePoint(code) : '';
      i += digits.length;
    } else if (rest[0] === 'c' && rest.length > 1) {
      text += String.fromCharCode(rest.charCodeAt(1) & 0x1f);
      i += 2;
    } else {
      text += ANSI[rest[0]] ?? `\\${rest[0]}`;
      i += 1;
    }
  }
  return [text, i];
}

// words returns the words of a shell command as { raw, value }: raw is the text of the word as
// the command has it; value is that text with quotes and backslashes removed, a backslash and
// line break dropped outside single quotes, and the escapes of a $'...' quote decoded. Spaces,
// line breaks and ; & | < > ( ) end a word outside quotes. Other than in $'...', it reads $ and
// backticks as plain characters.
function words(command) {
  const out = [];
  let word = null;
  const begin = (start) => {
    if (word === null) word = { start, value: '' };
  };
  const end = (at) => {
    if (word !== null) {
      out.push({ raw: command.slice(word.start, at), value: word.value });
    }
    word = null;
  };
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i];
    const start = i;
    if (ch === '\\' && command[i + 1] === '\n') {
      i += 1;
    } else if (/[\s;&|<>()]/.test(ch)) {
      end(i);
    } else if (ch === '\\' && i + 1 < command.length) {
      begin(start);
      i += 1;
      word.value += command[i];
    } else if (ch === '$' && command[i + 1] === "'") {
      begin(start);
      const [text, stop] = ansi(command, i);
      word.value += text;
      i = stop;
    } else if (ch === "'") {
      begin(start);
      const close = command.indexOf("'", i + 1);
      const stop = close === -1 ? command.length : close;
      word.value += command.slice(i + 1, stop);
      i = stop;
    } else if (ch === '"') {
      begin(start);
      for (i += 1; i < command.length && command[i] !== '"'; i += 1) {
        if (command[i] === '\\' && command[i + 1] === '\n') {
          i += 1;
          continue;
        }
        if (command[i] === '\\' && /["\\$`]/.test(command[i + 1] || '')) i += 1;
        word.value += command[i];
      }
    } else {
      begin(start);
      word.value += ch;
    }
  }
  end(command.length);
  return out;
}

// clock returns milliseconds from a monotonic clock, which a step of the system clock does not
// change.
function clock() {
  return performance.now();
}

const short = (raw) => (raw.length > 60 ? `${raw.slice(0, 59)}…` : raw);

// childEnv returns the environment for a child process of the guard: that of the hook without
// NODE_OPTIONS, which a file of the workspace can reach and which would load code in the child.
function childEnv() {
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  return env;
}

// decide returns the reason to deny a call, or null to let it run. kind is 'write' for a tool
// that writes, edits or deletes a file, with its arguments args; 'shell' for a shell command,
// with args.command; and anything else for a tool that the guard lets run.
function decide({ kind, args, env = process.env, script = process.argv[1] }) {
  if (!env.QORY_RUN_ID) return null;
  if (kind === 'write') {
    for (const [key, text] of strings(args)) {
      if (TEXT_KEYS.has(key)) continue;
      // The whole text as one path, each word, and the path of each header line of a Codex
      // patch, split at each line break of PATCH_BREAK, so that a path with a space counts.
      const paths = [text, ...text.split(PATCH_BREAK).map((line) => line.trim())
        .filter((line) => PATCH_HEADER.test(line)).map((line) => line.replace(PATCH_HEADER, ''))];
      if (reportsJson(text) || paths.some(pathJson)) return WRITE_REASON;
      if (envWord(text) || paths.some(envName)) return ENV_REASON;
    }
    return null;
  }
  if (kind === 'shell') {
    const command = args !== null && typeof args === 'object' ? args.command : undefined;
    if (typeof command !== 'string') return null;
    if (runsChecks(command, env, script)) return null;
    const reports = reportsShell(command, env, script, false);
    if (reports) return reports;
    const spelled = words(command).find(({ value }) => ENV_FILE.test(value));
    if (spelled !== undefined) {
      return `${ENV_SHELL_REASON}\nThe shell turns the word ${spelled.raw} into ${spelled.value}.`;
    }
    const special = notProgram(command, env);
    return special === null ? null : SPECIAL_REASON + special;
  }
  return null;
}

// reportsShell returns the deny of command, a shell command in a run, that can write into
// .reports/, as writesInto of tool-guard.cjs reads it, or null. checks.cjs alone passes, and
// so does checks.cjs as a command of the call, as no command of it is dark. checks is whether
// command is checks.cjs alone, when the caller has read it already.
function reportsShell(command, env = process.env, script = process.argv[1], checks = undefined) {
  if (!env.QORY_RUN_ID || !REPORTS.test(command)) return null;
  if (checks ?? runsChecks(command, env, script)) return null;
  // tool-guard.cjs requires this file, so it loads here, after this file has loaded. The read
  // ends by HOOK_MS of the hook process. No entry file calls decide later, as safeDecide
  // denies first; another caller gets HOOK_MS from the call.
  const until = clock() < HOOK_MS ? HOOK_MS : clock() + HOOK_MS;
  const { vars } = callStart(command, env);
  const found = require('./tool-guard.cjs').writesInto(command, REPORTS, {
    skip: (text) => runsChecks(text, env, script, 'checks.cjs', vars), now: clock, until });
  if (!found) return null;
  if (found.how !== 'opaque') return shellWriteReason(found.tool);
  // The file, or the value that the call gives a variable that is the whole word.
  const [, name] = /^\$\{?(\w+)\}?$/.exec(found.file) || [];
  return found.file === 'checks.cjs' ||
    (name && new RegExp(`\\b${name}=[^\\s;=]*/checks\\.cjs\\b`).test(command))
    ? CHECKS_REASON : shellOpaqueReason(found.tool);
}

// The deny of a call that made decide throw. The second line has the error.
const FAILED_REASON = 'Send a smaller call: the guard failed on this call and blocks it.\n';

// safeDecide returns what decide returns for call, or, when decide throws in a run, a deny with
// FAILED_REASON and the error. The entry files call it, so that a call that the guard cannot read
// is blocked.
// HOOK_MS is the time from the start of a hook process after which safeDecide denies a call
// before it reads it: the hook has 10 s, and the entry file of Copilot CLI calls safeDecide
// once for each string argument of a typing tool.
const HOOK_MS = 8000;
// HOOK_CHARS is the number of characters of text, in all the strings of all the calls of one hook
// process, over which safeDecide denies the call that crosses it: one call of 55 MB or more ran
// past the 10 s of the hook although the time was read before the call.
const HOOK_CHARS = 8 * 1024 * 1024;
const SEND_LESS = 'Send fewer or smaller arguments in one tool call.\n';
const TIME_REASON = `${SEND_LESS}The guard of .reports/ used more than 8 seconds of the 10 seconds ` +
  'of its hook, and blocks the call.';
const SIZE_REASON = `${SEND_LESS}The arguments of this call are more than 8 MiB of text, and the ` +
  'guard of .reports/ does not read that much in the 10 seconds of its hook, so it blocks the call.';
let hookChars = 0;

// The stdin of a hook in a run is read by a child process, which stops at INPUT_BYTES + 1 bytes,
// so that an input of any size uses at most that much memory and a writer that sends little or
// nothing, with no end of input, cannot hold the hook past HOOK_MS: the parent kills the child
// at that time. The read of fd 0 blocks and no fs call in this process can be interrupted, which
// is why the read is in a child. Cost: one more process start in each hook of a run.
// shortcut: the child writes the text to a pipe, so an input near INPUT_BYTES is copied once more,
// replace with a read in this process if a runtime gives the hook a non-blocking stdin.
const INPUT_BYTES = 16 * 1024 * 1024;
const INPUT_REASON = `${SEND_LESS}The input of this call is more than 16 MiB, and the guard of ` +
  '.reports/ does not read that much in the 10 seconds of its hook, so it blocks the call.';
const UNREADABLE_REASON = 'Send the call again.\n' +
  'The guard of .reports/ could not read the input of this call, and blocks it.';
// The child exits 3 for an input over the limit, and writes the input to stdout otherwise. A
// wait of 5 ms follows an EAGAIN, and the end of the input is a read of 0 bytes or the error EOF.
const READER = "const fs = require('fs'); const limit = Number(process.argv[1]);" +
  'const chunk = Buffer.allocUnsafe(65536); const parts = []; let total = 0;' +
  'for (;;) { let n;' +
  ' try { n = fs.readSync(0, chunk, 0, chunk.length, null); } catch (error) {' +
  "  if (error.code === 'EAGAIN') { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5); continue; }" +
  "  if (error.code === 'EOF') break; process.exit(4); }" +
  ' if (n === 0) break; total += n; if (total > limit) process.exit(3);' +
  ' parts.push(Buffer.from(chunk.subarray(0, n))); }' +
  'process.stdout.write(Buffer.concat(parts));';

// readStdin returns { text, reason } for the stdin of a hook. Outside a run (QORY_RUN_ID is not
// set), it reads all of stdin, as before. In a run, reason is INPUT_REASON for an input of more
// than INPUT_BYTES bytes, and TIME_REASON when the input does not end by HOOK_MS; the caller
// denies the call, before it parses or resolves a path from the input. A stdin that cannot be
// read gives the text ''.
function readStdin(env = process.env) {
  if (!env.QORY_RUN_ID) {
    try {
      return { text: fs.readFileSync(0, 'utf8'), reason: null };
    } catch {
      return { text: '', reason: null };
    }
  }
  const left = HOOK_MS - clock();
  if (!(left >= 1)) return { text: '', reason: TIME_REASON };
  const read = childProcess.spawnSync(process.execPath, ['-e', READER, String(INPUT_BYTES)], {
    stdio: ['inherit', 'pipe', 'ignore'], env: childEnv(), timeout: Math.ceil(left),
    killSignal: 'SIGKILL', maxBuffer: INPUT_BYTES + 1 });
  if (read.error && read.error.code === 'ETIMEDOUT') return { text: '', reason: TIME_REASON };
  if (read.error || read.status === null || read.signal) return { text: '', reason: null };
  if (read.status === 3) return { text: '', reason: INPUT_REASON };
  return { text: read.status === 0 ? read.stdout.toString('utf8') : '', reason: null };
}

// readGuardInput returns { input, reason } for the entry files: input is the JSON object on stdin,
// or {} when there is none. In a run, reason is the reason of readStdin for an input over the
// limit or one that does not end in time, and UNREADABLE_REASON for stdin that is not a JSON
// object, and the entry file denies the call with it. Outside a run, reason is null and an input that cannot be read is {}.
function readGuardInput(env = process.env) {
  const { text, reason } = readStdin(env);
  if (reason) return { input: {}, reason };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
    return { input: data, reason: null };
  }
  return { input: {}, reason: env.QORY_RUN_ID ? UNREADABLE_REASON : null };
}

// textChars returns the size of value for the limit HOOK_CHARS, from lengths only, with no scan
// of any text: the length of each string, the length of each key of an object plus 16 for the
// entry, and 8 for each item of an array, whatever the item is (the guard walks the keys and
// the items too, and 4,000,000 entries of `"<base36>":""` took 9.4 s). It walks arrays and
// objects in a loop, with no recursion, so no depth overflows the stack. The sum is a measure of
// the work, not an exact count of characters.
// shortcut: the costs 16 and 8 come from timings on one machine (4,000,000 entries took 9.4 s), not
// from a model of the walk; replace them with a measured time for each entry if the limit moves.
const ENTRY_COST = 16;
const ITEM_COST = 8;
function textChars(value) {
  let chars = 0;
  const stack = [value];
  while (stack.length > 0) {
    const one = stack.pop();
    if (typeof one === 'string') {
      chars += one.length;
    } else if (Array.isArray(one)) {
      chars += ITEM_COST * one.length;
      for (const item of one) {
        if (typeof item === 'string') chars += item.length;
        else if (item !== null && typeof item === 'object') stack.push(item);
      }
    } else if (one !== null && typeof one === 'object') {
      for (const key of Object.keys(one)) {
        chars += key.length + ENTRY_COST;
        const item = one[key];
        if (typeof item === 'string') chars += item.length;
        else if (item !== null && typeof item === 'object') stack.push(item);
      }
    }
  }
  return chars;
}

function safeDecide(call) {
  const env = call.env || process.env;
  const run = Boolean(env.QORY_RUN_ID);
  try {
    if (run) {
      if (clock() > HOOK_MS) return TIME_REASON;
      // A throw here denies the call.
      hookChars += textChars(call.args);
      if (hookChars > HOOK_CHARS) return SIZE_REASON;
    }
    return decide(call);
  } catch (error) {
    return run
      ? `${FAILED_REASON}The guard of .reports/ stopped on this call: ${String(error).slice(0, 200)}`
      : null;
  }
}

module.exports = { readStdin, readGuardInput, INPUT_REASON, decide, safeDecide, runsChecks,
  callStart, withoutRedirect, reportsJson, foldCase,
  REPORTS, WRITE_REASON, ENV_REASON, ENV_SHELL_REASON, shellWriteReason, shellOpaqueReason,
  CHECKS_REASON, reportsShell,
  FAILED_REASON, SPECIAL_REASON };
