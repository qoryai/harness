// The parts that every file of the checks script uses: the limits of its output, the text of
// a finding, files and JSON, the run of one check, and the artifact folders.
'use strict';

const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const ARTIFACTS = ['/tmp/qory-artifacts', '.qory/artifacts'];

const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

const RUN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

// The name of an agent as a session starts it: the agent, or <prefix>:<agent> where the
// runtime registers the harness's agents under a prefix, such as harness:code-reviewer. The
// group captures the agent.
const STARTED = /^(?:[A-Za-z0-9][A-Za-z0-9._-]*:)?([a-z0-9][a-z0-9-]{0,63})$/;

const LIMIT = /^[1-9][0-9]?$/;

const LINE = 200;

const QUOTE = 80;

// The most characters of a name, a path or a value in the first line of a finding, so that
// the first line keeps the fix within 100 characters. The lines after it have the whole value.
const SHORT = 40;

// A draft above its limit is refused, so that no check runs long on it: MAX_JSON_BYTES for a
// .json file, the most that Qory Apiary takes for a JSON document, and MAX_BYTES for any other.
const MAX_BYTES = 256 * 1024;
const MAX_JSON_BYTES = 1024 * 1024;

// mostBytes returns the most bytes of the draft file name of def, a type of the registry:
// def.maxBytes, when it is set, else the limit of the file's kind.
const mostBytes = (name, def = {}) =>
  def.maxBytes || (name.endsWith('.json') ? MAX_JSON_BYTES : MAX_BYTES);

// At most this many lines of findings are printed, the line of how many are left out
// included: qory keeps at most 200 lines that are not blank of the stdout of a push check,
// and drops the rest with no line that counts them.
const MAX_FINDING_LINES = 200;

// The <run> of starts when the session has no run id; begin makes its key.
const LOCAL = 'local';

// At most this many members of a group start together, so that one machine runs a bounded
// number of agents at once. agents.max_threads of settings/codex/config.toml is the same
// number.
const PLACES = 10;

// Each member that starts needs this many times the size of the copy of the working folder
// for a reviewer free on its disk, for the copies and outputs that a reviewer makes. The copy
// has no .git and no .qory.
const DISK_FACTOR = 2;

// Missing exits 3 with message, the line that starts with the fix, and the lines of more
// after it, such as the value that the fix rests on. With listed true, each entry of more is
// a finding, which a count of the findings includes, not a line after the first one.
class Missing extends Error {
  constructor(message, more = [], listed = false) {
    super(message);
    this.more = more;
    this.listed = listed;
  }
}

// The refused characters, as listed in
// artifact-text (SKILL.md:18-24: "No text contains one of these characters"): the bidirectional
// marks and controls, the invisible characters, and the line and paragraph separators.
const REFUSED_SET =
  '\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069' +
  '\\u00AD\\u180E\\u200B\\u2060-\\u2064\\uFEFF\\uFFF9-\\uFFFB' +
  '\\u2028\\u2029';

const REFUSED = new RegExp(`[${REFUSED_SET}]`, 'u');

const REFUSED_ALL = new RegExp(`[${REFUSED_SET}]`, 'gu');

// artifact-text (SKILL.md:15-17: "Tab and line feed are the only control characters").
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/u;

const CONTROL_ALL = /[\u0000-\u001F\u007F-\u009F]/gu;

const hex = (char) => `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;

// cut returns text cut to size characters, counted by code point, so that no surrogate pair
// is split, with ... at the end when it cuts. It cuts before the marks that combine with the
// last character it keeps, so that no mark is split from its character.
function cut(text, size) {
  const chars = [...text];
  if (chars.length <= size) return text;
  let end = size - 3;
  while (end > 0 && /\p{M}/u.test(chars[end])) end -= 1;
  return `${chars.slice(0, end).join('')}...`;
}

// given returns an argument of argv as the line about a wrong argument shows it: the word
// missing when the argument is not there.
const given = (value) => (value === undefined ? 'missing' : value);

// short returns text, or its start and its end with ... between them when it has more than
// size characters, counted by code point, so that a first line keeps the fix within 100
// characters. Give the whole text on a line after the first.
function short(text, size = SHORT) {
  const chars = [...String(text)];
  if (chars.length <= size) return chars.join('');
  const head = Math.ceil((size - 3) / 2);
  return `${chars.slice(0, head).join('')}...${chars.slice(head - size + 3).join('')}`;
}

// cleanLine returns text as one line with no control, refused and hidden characters.
function cleanLine(text) {
  return String(text).replace(CONTROL_ALL, ' ').replace(REFUSED_ALL, '').replace(HIDDEN, '')
    .trimEnd();
}

// plainLine returns cleanLine of text, cut to LINE characters.
function plainLine(text) {
  return cut(cleanLine(text), LINE);
}

// findingLines returns the lines of a finding, each made plain by plainLine. A finding has
// its fix on the first line, at most 100 characters, and may give the cause and the values on
// the lines after it, which checks.cjs prints indented by two spaces. A finding { text, whole }
// has the lines of text, then the lines of whole, which are not cut.
function findingLines(finding) {
  if (finding && typeof finding.whole === 'string') {
    return [...findingLines(finding.text), ...finding.whole.split(/\r?\n/).map(cleanLine)];
  }
  return String(finding).split(/\r?\n/).map(plainLine);
}

// quote returns text from a draft, cut to QUOTE characters, in double quotes.
function quote(text) {
  return `"${cut(String(text).replace(CONTROL_ALL, ' ').replace(REFUSED_ALL, '').trim(), QUOTE)}"`;
}

// The characters that show nothing and that the text of another session may hide an
// instruction in, beside REFUSED_ALL: the Unicode classes Default_Ignorable_Code_Point (the
// tag characters, the joiners, the variation selectors, the Hangul fillers and others) and Cf
// (format characters), the object replacement character, and a lone surrogate.
const HIDDEN = /[\p{Default_Ignorable_Code_Point}\p{Cf}\uFFFC\uD800-\uDFFF]/gu;

// plain returns text for a line: no control, refused or hidden character.
const plain = (text) => text.replace(CONTROL_ALL, ' ').replace(REFUSED_ALL, '')
  .replace(HIDDEN, '').trim();

// quoteBoth returns [a, b] as quote returns each, but when the two cut texts would read the
// same and the texts differ, each starts at most 20 characters before the first character
// where they differ, after "...", so that a reader sees where they differ.
function quoteBoth(a, b) {
  const clean = (text) => [...String(text).replace(CONTROL_ALL, ' ').replace(REFUSED_ALL, '')
    .trim()];
  const [first, second] = [clean(a), clean(b)];
  const same = quote(a) === quote(b);
  if (!same || first.join('') === second.join('')) return [quote(a), quote(b)];
  let at = 0;
  while (at < first.length && first[at] === second[at]) at += 1;
  const from = Math.max(0, at - 20);
  const part = (chars) => `"${cut(`...${chars.slice(from).join('')}`, QUOTE)}"`;
  return [part(first), part(second)];
}

// fullQuote returns text, such as a path, in double quotes with no cut. It replaces each
// control character by a space and removes each refused and hidden character, and keeps the
// spaces at both ends, which the quotes show.
function fullQuote(text) {
  return `"${String(text).replace(CONTROL_ALL, ' ').replace(REFUSED_ALL, '')
    .replace(HIDDEN, '')}"`;
}

// plural returns the count and the noun, with the plural form for any count but 1.
const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

// inside reports whether the real path file is under root.
function inside(file, root) {
  const relative = path.relative(root, file);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

// lexists reports whether file exists, a link to nothing included.
function lexists(file) {
  try {
    fs.lstatSync(file);
    return true;
  } catch {
    return false;
  }
}

function readFile(file, what) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    throw new Missing(`Name a file that exists and can be read.\n${what} cannot be read.`);
  }
}

function parseJson(text, name, list) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Missing(`Write ${short(path.basename(name))} as valid JSON.\n` +
      `${name} does not parse.`);
  }
  if (list && (!data || !Array.isArray(data[list]))) {
    throw new Missing(`Give ${short(path.basename(name))} the list ${list}.\n` +
      `${name} has no list ${list}.`);
  }
  return data;
}

// writeJson writes data to file through a temporary file, so that no reader sees half a file.
// folder is the words for the folder of file in the fix of a failed write.
function writeJson(file, data, folder = 'the artifact folder') {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`);
    fs.renameSync(temporary, file);
  } catch {
    throw new Missing(`Make ${folder} writable.\n${file} cannot be written.`);
  }
}

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// cleanNote returns the text of a note of `work-item show` with the line breaks and the
// characters that the schema of a source takes.
const cleanNote = (text) => text.replace(/\r\n?/g, '\n')
  .replace(/[^\P{Cc}\t\n]|[\u2028\u2029]|(?![\u200c\u200d])\p{Cf}/gu, '');

// commentKey returns the id of a comment or a reply with no id in Qory Apiary, of its time and
// its text as cleanNote returns it: cm_ and the first 16 hexadecimal digits of the SHA-256 of
// the time, a line feed and the text. Two comments with one time and one text are one.
const commentKey = (at, text) => `cm_${sha256(Buffer.from(`${at}\n${text}`)).slice(0, 16)}`;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// jsonKind returns the word for what a JSON value is, or missing.
function jsonKind(value) {
  if (value === undefined) return 'missing';
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'a list';
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`;
}

// valueText returns a string in quotes, a number as it is, and otherwise what jsonKind returns.
function valueText(value) {
  if (typeof value === 'string') return quote(value);
  return typeof value === 'number' ? String(value) : jsonKind(value);
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;

const label = (entry, kind, number) => (ID.test(entry.id || '') ? entry.id : `${kind} ${number}`);

// entries returns the objects of list, and finds each entry that is no object. what is the
// word for one entry and file the file that has the list.
function entries(run, list, what, file) {
  return list.filter((entry, place) => {
    if (isObject(entry)) return true;
    run.find(`Write ${what} ${place + 1} of ${file} as an object: it is ${jsonKind(entry)}.`);
    return false;
  });
}

// characterCount counts by code point, as a person counts characters.
const characterCount = (text) => [...text].length;

// sized finds a member that is no text, or whose length is outside 1 to most characters.
function sized(run, value, member, most, { optional = false } = {}) {
  if (value === undefined && optional) return;
  const count = typeof value === 'string' ? characterCount(value) : 0;
  if (typeof value !== 'string' || count < 1 || count > most) {
    const has = typeof value === 'string'
      ? `has ${plural(count, 'character')}`
      : `is ${jsonKind(value)}`;
    run.find(`Write ${short(member, 48)} as text of 1 to ${most} characters.\n` +
      `${member[0].toUpperCase()}${member.slice(1)} ${has}.`);
  }
}

class Run {
  constructor(context) {
    this.context = context;
    this.findings = [];
    this.checked = [];
    this.told = [];
    // The text of each file of the check by its name, as read, with its line breaks as
    // they are: the check reads each file with CRLF changed to LF.
    this.raw = new Map();
  }

  find(text) {
    this.findings.push(findingLines(text).join('\n'));
  }

  // tell records a line that check prints on stderr for the session to pass on unchanged,
  // such as the extensions that a check of a type used. push and end print no such line. The
  // line is not cut, so that it stays whole; a line break in text becomes a space.
  tell(text) {
    this.told.push(String(text).replace(/[\r\n]/g, ' '));
  }

  // did records the name of a check for the last line.
  did(name) {
    if (!this.checked.includes(name)) this.checked.push(name);
  }
}

// The path of qory inside the wall of a run, which qory mounts in the containers of the agent,
// of the setup and of the work after it, and in no other place.
const WALLED_QORY = '/qory/qory';

// walled reports whether this process runs inside the wall of a run, by WALLED_QORY. Every
// check of the wall calls it, so that a new sign of the wall changes this function alone. A run
// on the computer of a member has no wall: inRun of lib/run-id.cjs reports a run with or without.
function walled() {
  return fs.existsSync(WALLED_QORY);
}

// qoryPath returns /qory/qory inside the wall of a run and qory from PATH without it, as
// run-artifacts lists.
function qoryPath() {
  return walled() ? WALLED_QORY : 'qory';
}

// The most time, in ms, of one call of qory that reads the run API, such as `work-item show` or
// `artifact pull`, while it sends the read again during a restart of Qory Apiary or the gateway.
// qory bounds a read at 150 s, and this adds 20 s of margin.
// A budget that holds reads adds one read's limit once. tool-guard.cjs copies it as WAIT_LIMIT;
// end-gate.cjs sizes CHECK_MS from it.
const QORY_READ_MS = 170000;

// The most time, in ms, of `qory artifact push`: qory reads before it sends the POST once.
const QORY_PUSH_MS = 100000 + QORY_READ_MS;

// The title line that qory prints before an error: its mark and its name.
const QORY_TITLE = /^🐝 qory$/u;

// qoryOutput returns what a call of qory printed, stderr first, as one line: each line trimmed,
// with no empty line and no title line, joined by a space.
function qoryOutput(ran) {
  return `${ran.stderr || ''}\n${ran.stdout || ''}`.split('\n')
    .map((line) => line.trim()).filter((line) => line && !QORY_TITLE.test(line)).join(' ');
}

// The most bytes that workItemShow reads of `work-item show`: the snapshot's comments, ticket
// and instruction stay within 768 KiB, and the rest of it is small.
const SHOW_BYTES = 4 * 1024 * 1024;

// workItemShow runs `<program> work-item show` with env, and returns { ran, item }: the result
// of the run, and the JSON value that it printed, or null when it printed none. The caller
// states each failure in its own lines. spawn, when given, replaces spawnSync.
function workItemShow(program, env, spawn = childProcess.spawnSync) {
  const ran = (spawn || childProcess.spawnSync)(program, ['work-item', 'show'],
    { env, encoding: 'utf8', timeout: QORY_READ_MS, maxBuffer: SHOW_BYTES });
  let item = null;
  if (!ran.error && ran.status === 0) {
    try {
      item = JSON.parse(ran.stdout);
    } catch {
      item = null;
    }
  }
  return { ran, item };
}

// folderOf returns the real path of the artifact folder that has file, so that a folder of
// an earlier run is never used for a file outside it.
function folderOf(deps, file) {
  let real;
  try {
    real = fs.realpathSync(file);
  } catch {
    throw new Missing(`Name a file that exists.\n${file} does not exist.`);
  }
  for (const folder of deps.artifacts) {
    let root;
    try {
      root = fs.realpathSync(path.resolve(deps.cwd, folder));
    } catch {
      continue;
    }
    if (inside(real, root)) return root;
  }
  throw new Missing('Name a file under the artifact folder.\n' +
    `${file} is not under ${deps.artifacts.join(' or ')}.`);
}

// The most milliseconds that a call tries to take a lock, and the pause between two tries.
const LOCK_WAIT = 10000;
const LOCK_PAUSE = 20;

// A break file is stale when it is older than this. A call keeps the break file only for one
// read and one remove of a stale lock, so a break file stays only when its process was killed
// in that step. The bound is half of LOCK_WAIT, so a call that waits removes such a break file
// before it exits 3.
const BREAK_AGE = 5000;

// An empty lock is stale when it is older than this. A call writes its process id into the
// lock right after it makes the file, so an empty lock this old has no holder: its call was
// killed between the two steps. The bound is half of LOCK_WAIT, so a call that waits
// removes such a lock before it exits 3.
const EMPTY_AGE = 5000;

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// staleKey returns a key when lock is stale, else null: pid:<id> for the id of a process
// that no longer runs, and empty for an empty lock older than EMPTY_AGE. A lock of a
// process whose id the system gave to a new process counts as live, and so do a newer empty
// lock and a lock with other text.
function staleKey(lock) {
  let text;
  let age;
  try {
    text = fs.readFileSync(lock, 'utf8').trim();
    age = Date.now() - fs.statSync(lock).mtimeMs;
  } catch {
    return null;
  }
  if (text === '') return age > EMPTY_AGE ? 'empty' : null;
  if (!/^[1-9][0-9]*$/.test(text)) return null;
  try {
    process.kill(Number(text), 0);
    return null;
  } catch (error) {
    return error.code === 'ESRCH' ? `pid:${text}` : null;
  }
}

// breakStale removes lock, stale with key, while this call has the break file <lock>.break,
// made with the flag wx, and only when a new read and stat of the lock give the same key.
// A new empty lock of another call has a new file time, so it is never removed. Without
// the break file, a call could remove the new lock that another call made after the stale
// one was gone. With it, two calls remove a lock at once only when both find an old break
// file: a break file older than BREAK_AGE is removed, and two calls that both find it old
// can still both make a new one. It returns whether this call had the break file.
function breakStale(lock, key) {
  const breaker = `${lock}.break`;
  try {
    fs.closeSync(fs.openSync(breaker, 'wx'));
  } catch {
    try {
      const age = Date.now() - fs.statSync(breaker).mtimeMs;
      if (age > BREAK_AGE) fs.rmSync(breaker, { force: true });
    } catch {
      // Another call removed the break file first.
    }
    return false;
  }
  try {
    if (staleKey(lock) === key) fs.rmSync(lock, { force: true });
  } finally {
    fs.rmSync(breaker, { force: true });
  }
  return true;
}

// withLock runs work while this call has the lock of file. Two calls read and write file
// at once only when both find an old break file (see breakStale). The lock is the file
// <file>.lock, which the call makes with the flag wx and writes its process id into.
// It removes the lock when work ends, also when the write of the id or work throws. It
// tries again every LOCK_PAUSE ms, and removes a stale lock, as after a kill, through
// breakStale: the guards of .reports deny a shell rm of a lock there in a run. verb is the
// verb of checks.cjs that takes the lock, for the fix of a lock that stays. io.lockWait
// replaces LOCK_WAIT. busy, when given, returns the Missing of a lock that stays, from the
// path of the lock and the seconds of tries.
function withLock(io, file, verb, work, busy = null) {
  const lock = `${file}.lock`;
  const wait = io.lockWait ?? LOCK_WAIT;
  const start = Date.now();
  const unmade = (error) => new Missing('Make the folder of the lock file writable: the lock ' +
    'cannot be made.', [`${lock} cannot be made: ${error.code || error.message}.`]);
  let handle;
  for (;;) {
    try {
      handle = fs.openSync(lock, 'wx');
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw unmade(error);
    }
    // After the call removes a stale lock, it tries again at once, but only within wait: a
    // new stale lock on every pass would otherwise keep the call in this loop.
    const key = staleKey(lock);
    if (key !== null && breakStale(lock, key) && Date.now() - start < wait) continue;
    if (Date.now() - start >= wait) {
      if (busy) throw busy(lock, wait / 1000);
      throw new Missing(
        `Report to a member: checks.cjs ${verb} cannot run, because its lock file still exists.`,
        [`${lock} still exists after ${wait / 1000} s of tries.`]);
    }
    pause(LOCK_PAUSE);
  }
  try {
    try {
      try {
        fs.writeSync(handle, String(process.pid));
      } finally {
        fs.closeSync(handle);
      }
    } catch (error) {
      throw unmade(error);
    }
    return work();
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

// artifactFolder returns the real path of the first artifact folder that exists.
function artifactFolder(deps) {
  for (const folder of deps.artifacts) {
    try {
      return fs.realpathSync(path.resolve(deps.cwd, folder));
    } catch {
      // The next folder.
    }
  }
  throw new Missing('Pull the work item\'s artifacts first: no artifact folder exists.');
}

// sameContent reports whether the files one and two, of one name, have the same content: the
// same bytes, or for a .json file the same value. Older versions of the questions and the
// review comments that a member changed are JSON on one line, and copy of versions.cjs gives
// such a file line breaks.
function sameContent(one, two) {
  const [a, b] = [fs.readFileSync(one), fs.readFileSync(two)];
  if (a.equals(b)) return true;
  if (!one.endsWith('.json')) return false;
  try {
    return isDeepStrictEqual(JSON.parse(a), JSON.parse(b));
  } catch {
    return false;
  }
}

module.exports = {
  ARTIFACTS, NAME, RUN, STARTED, LIMIT, LINE, QUOTE, SHORT, MAX_BYTES, mostBytes, LOCAL, PLACES,
  MAX_FINDING_LINES, DISK_FACTOR, Missing, REFUSED, REFUSED_ALL,
  CONTROL, CONTROL_ALL, HIDDEN, plain, hex, cut, short, given, cleanLine, plainLine,
  findingLines, quote, quoteBoth, fullQuote, plural, inside, lexists,
  readFile, sameContent, parseJson, writeJson, sha256, cleanNote, commentKey, isObject, jsonKind,
  valueText, ID, label, entries,
  characterCount, sized, Run, walled, qoryPath, QORY_READ_MS, QORY_PUSH_MS, QORY_TITLE, qoryOutput,
  workItemShow, folderOf, artifactFolder, pause, withLock,
};
