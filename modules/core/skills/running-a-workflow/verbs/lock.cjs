// lock and lock --verify: the lock of listed files. A type of the registry has a lock
// when it has the member `lock`, { files(data, env, verb), folder(dir, env, verb),
// fill(data, folder, io), writable(args), refused(args) }; fill, writable and refused are
// optional. The tool guard calls writable and refused, which hooks/tool-guard.cjs documents.
// files returns the files that a version of the type lists, each { folder, path, entry,
// record, problem }, or null when the version has no such list. folder is '' or a folder under
// the working folder, path is the file's path below it, entry.sha256 is the file's
// SHA-256 as 64 lower-case hexadecimal digits, and problem, when set, is the line, or a
// list of 1 to 5 lines, of a file that the type refuses. record, when set, is an object that
// the tool guard passes to writable for the file. folder, which a type may leave
// out, returns the line, or the lines, that refuse dir as the working folder, or null.
// env is the environment of the call, and verb is `lock`, `lock --verify` or `step end`, as a
// line of the type shows it. fill may return findings on the draft, each a line or a list of
// lines: with any, lock writes nothing, records nothing and pushes nothing, and prints
// them. A type may also have record(data, folder, io), which sets the
// members of data that the lock records from folder, the artifact folder of the draft, after
// fill and before lock writes it, and verify(data, store, io), which returns the findings of
// lock --verify on those members against store, the folder of the pulled lock: each a line or
// a list of lines.
// gate(data, folder, io), which a type may leave out, returns the findings of lock on a draft
// that passed its check, each a line or a list of lines: with any, lock pushes nothing.
// source(io, verb), which a type may leave out, returns null, or { version, sha256 }: the
// version of the type that qory ran before the session, and the SHA-256 of its main file,
// which a read with pinned set reads in its place (readPinned).
// counts(data), which a type may leave out, reports whether data, a stored version, counts:
// a version that the schema of its type refuses does not, and is read as no lock (unfit).
//
// lock <file> exits 0 also when it locks nothing for a finding, whose lines the session acts
// on, and its last line then starts with "Locked nothing"; it exits 1 only when qory could not
// start. lock --verify exits 1 when a listed file changed.
// lock <file> fills entry.sha256 of each listed file from the working folder, calls fill of the
// type with the parsed draft, the artifact folder and io, whose inputs is the path of
// lock --inputs or null, so that the type fills what it derives from other artifacts, writes
// <file>, checks it as `check --inputs` does, with the same inputs, and pushes it with
// `<qory> artifact push <type> <file>`. In a walled run, qory runs the push check of the type
// before Qory Apiary stores the lock, and a lock that the check refuses is not stored.
// lock --verify reads the version that counts, and finds each listed file that differs from
// its SHA-256. In a run, lock invalidates the cache of lib/lock-cache.cjs before and after its
// push, and lock --verify pulls and writes the lock it read to that cache.
'use strict';

const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const {
  MAX_FINDING_LINES, Missing, QORY_READ_MS, QORY_TITLE, artifactFolder, folderOf, inside, isObject,
  parseJson, plural, qoryPath, quote, readFile, short, writeJson,
} = require('../lib/base.cjs');
const { Context } = require('../lib/context.cjs');
const { checkFiles } = require('../lib/drafts.cjs');
const lockCache = require('../lib/lock-cache.cjs');
const { runId } = require('../lib/run-id.cjs');

// A SHA-256 as the lock lists it, and a version number of --version.
const HASH = /^[0-9a-f]{64}$/;
const VERSION = /^[1-9][0-9]{0,8}$/;

// The bytes that one read of a listed file takes, so that a large file needs no large buffer.
const CHUNK = 1024 * 1024;

// The most bytes of a main file of a version that readPinned reads.
const MAX_PINNED = 16 * 1024 * 1024;

// The milliseconds that one push of qory may take, as end allows its verdict. A pull takes at
// most QORY_READ_MS.
const QORY_TIME = 100000;

// lockType returns the one type of the registry with a lock.
function lockType(io) {
  const found = io.registry().types.filter((def) => isObject(def.lock) &&
    typeof def.lock.files === 'function');
  if (found.length === 1) return found[0];
  throw new Missing(found.length
    ? `Keep the lock in one type.\nThe types ${found.map((def) => def.type).join(', ')} each ` +
      'have one.'
    : 'Compose a module that adds a type with a lock: no type of the registry has one.');
}

// workingFolder returns the real path of the working directory of io, the working folder:
// qory starts each session there, for verb, `lock`, `lock --verify` or `step end`. When
// def.lock.folder refuses it, it exits 3 with that line, or with those lines when it returns
// a list.
// The verify that binds runs in a later run, before any agent of it starts, so this check
// warns early and does not have to stop an agent that changed the folder.
function workingFolder(io, def, verb) {
  const dir = fs.realpathSync(io.cwd);
  const line = typeof def.lock.folder === 'function' ? def.lock.folder(dir, io.env || {}, verb)
    : null;
  if (Array.isArray(line) && line.length) throw new Missing(line[0], line.slice(1));
  if (line && !Array.isArray(line)) throw new Missing(line);
  return dir;
}

// printFindings prints findings, each a line or a list of lines, and last, as io.print does.
// The lines of a list after its first line are its cause, which io.print indents. Past
// MAX_FINDING_LINES lines, this keeps whole findings, so that no finding loses its second line,
// and the line after them counts the findings not shown and ends with again, the step that
// runs the check again.
function printFindings(io, findings, again, last) {
  const lines = findings.flat();
  const whole = (one) => [].concat(one).join('\n');
  if (lines.length <= MAX_FINDING_LINES) {
    io.print(findings.map(whole), last);
    return;
  }
  const shown = [];
  let used = 0;
  let kept = 0;
  for (const one of findings) {
    const more = [].concat(one);
    if (used + more.length > MAX_FINDING_LINES - 1) break;
    shown.push(whole(one));
    used += more.length;
    kept += 1;
  }
  const left = findings.length - kept;
  shown.push(`Fix the findings above and ${again}: ${left} more ` +
    `${left === 1 ? 'is' : 'are'} not shown.`);
  io.print(shown, last);
}

// The most lines of one problem: a finding of more lines would fill the lines that
// printFindings shows.
const PROBLEM_LINES = 5;

// filesOf returns the listed files of data, a version of def, or null when it has no list,
// for verb, `lock`, `lock --verify` or `step end`. A problem that is not a list of 1 to
// PROBLEM_LINES lines is a defect of def: it exits 3.
function filesOf(io, def, data, verb) {
  const files = def.lock.files(data, io.env || {}, verb, io);
  if (!Array.isArray(files) || !files.every((file) => isObject(file) &&
    typeof file.folder === 'string' && typeof file.path === 'string' && isObject(file.entry))) {
    return null;
  }
  const lines = (problem) => typeof problem === 'string' || (Array.isArray(problem) &&
    problem.length >= 1 && problem.length <= PROBLEM_LINES &&
    problem.every((one) => typeof one === 'string'));
  if (!files.every((file) => file.problem === undefined || lines(file.problem))) {
    throw new Missing(`Fix lock.files of type ${def.type}: a problem it returned is not 1 to ` +
      `${PROBLEM_LINES} lines of text.`);
  }
  return files;
}

// shownPath returns the path of a listed file as a finding shows it, and briefPath that path
// shortened, as the first line of a finding shows it.
const pathOf = (file) => (file.folder ? `${file.folder}/${file.path}` : file.path);
const shownPath = (file) => quote(pathOf(file));
const briefPath = (file) => quote(short(pathOf(file)));

// The kinds of entry that are no regular file, as a finding shows them.
const NOT_FILE = (file) => `Replace ${briefPath(file)} with a regular file.\n${shownPath(file)} ` +
  'is a folder, a FIFO or another entry that is no file.';

// place returns { full } for a listed file under root, the working folder, or { problem },
// the line of a path that leads outside root, passes a link or is no regular file, or
// { missing: true }, or { unreadable: true } when lstat fails for a reason other than a
// missing entry, such as a folder that the user may not read. It reads each part of the
// path with lstat, so no link counts.
function place(root, file) {
  const full = path.resolve(root, file.folder || '.', file.path);
  if (!inside(full, root)) {
    return { problem: `Give ${briefPath(file)} a path inside the working folder.\nThe path ` +
      `${shownPath(file)} ends outside that folder.` };
  }
  const parts = path.relative(root, full).split(path.sep);
  let dir = root;
  for (const [at, part] of parts.entries()) {
    dir = path.join(dir, part);
    let stat;
    try {
      stat = fs.lstatSync(dir);
    } catch (error) {
      return ['ENOENT', 'ENOTDIR'].includes(error && error.code) ? { missing: true }
        : { unreadable: true };
    }
    if (stat.isSymbolicLink()) {
      return { problem: `Replace the link in ${briefPath(file)} with the file it points to.\n` +
        `A locked path may contain no link, and ${shownPath(file)} has one.` };
    }
    const last = at === parts.length - 1;
    if (!last && !stat.isDirectory()) return { missing: true };
    if (last && !stat.isFile()) return { problem: NOT_FILE(file) };
  }
  return { full };
}

// eachChunk calls take with the bytes of the file full, at most CHUNK at a time, until take
// returns false. It returns false when full is no regular file. It opens full without
// following a link, and with O_NONBLOCK, so that the open of a FIFO put in place of the file
// after place read it returns at once.
function eachChunk(full, take) {
  const fd = fs.openSync(full, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) |
    (fs.constants.O_NONBLOCK || 0));
  try {
    if (!fs.fstatSync(fd).isFile()) return false;
    const buffer = Buffer.alloc(CHUNK);
    for (let read = fs.readSync(fd, buffer, 0, CHUNK, null); read > 0;
      read = fs.readSync(fd, buffer, 0, CHUNK, null)) {
      if (take(buffer.subarray(0, read)) === false) break;
    }
    return true;
  } finally {
    fs.closeSync(fd);
  }
}

// hashOf returns the SHA-256 of the file full, or null when full is no regular file.
function hashOf(full) {
  const hash = crypto.createHash('sha256');
  return eachChunk(full, (bytes) => { hash.update(bytes); }) ? hash.digest('hex') : null;
}

// fileBytes returns the bytes of the file at name, a path from the folder root, or null when a
// part of the path is a link, or when it is no regular file of at most most bytes that can be
// read.
function fileBytes(root, name, most) {
  const { full } = place(root, { folder: '', path: name });
  const chunks = [];
  let size = 0;
  try {
    return full && eachChunk(full, (bytes) => {
      size += bytes.length;
      chunks.push(Buffer.from(bytes));
      return size <= most;
    }) && size <= most ? Buffer.concat(chunks) : null;
  } catch {
    return null;
  }
}

// read returns the SHA-256 of a listed file under root, or { problem } with the finding of
// lines for a missing or unreadable file, or of place.
function read(root, file, lines) {
  if (file.problem) return { problem: file.problem };
  const at = place(root, file);
  if (at.problem) return at;
  if (at.missing) return { problem: lines.missing(file) };
  if (at.unreadable) return { problem: lines.unreadable(file) };
  try {
    const hash = hashOf(at.full);
    return hash === null ? { problem: NOT_FILE(file) } : { hash };
  } catch (error) {
    return { problem: error && error.code === 'ENOENT' ? lines.missing(file)
      : lines.unreadable(file) };
  }
}

// hashes returns { found, problems }: found maps each listed file that read finds to its
// SHA-256, and problems has the finding of each other file: a line, or a list of lines.
// lines has missing and unreadable, which return the finding of a listed file that the
// working folder does not have, or that cannot be read.
function hashes(root, files, lines) {
  const found = new Map();
  const problems = [];
  for (const file of files) {
    const got = read(root, file, lines);
    if (got.problem) problems.push(got.problem);
    else found.set(file, got.hash);
  }
  return { found, problems };
}

// qory runs `<qory> <args>` with the environment of io and returns what spawnSync returns. It
// runs the call for at most `most` ms, and when io.until, a time in ms, is set, only for the
// time up to it, as the tool guard sets it so that all calls of one hook share one budget. With no
// time left it starts nothing and returns { late: true }. io.now and io.spawn replace Date.now
// and spawnSync, for a caller that sets the clock and the process starter.
function qory(io, args, most) {
  const now = io.now || Date.now;
  const left = typeof io.until === 'number' ? Math.min(most, io.until - now()) : most;
  if (left <= 0) return { late: true, status: null, stdout: '', stderr: '' };
  return (io.spawn || childProcess.spawnSync)(qoryPath(), args,
    { env: io.env, encoding: 'utf8', timeout: left });
}

// outputLines returns the lines of what a call of qory printed, stdout first.
const outputLines = (ran) => `${ran.stdout || ''}\n${ran.stderr || ''}`.split('\n')
  .map((line) => line.trim()).filter(Boolean);

// refusalFindings returns the findings of what a failed call of qory printed, stdout first,
// with no title line of qory.
// qory prints an error on stderr as a line that starts with "✗ ", and each line after it
// indented by two spaces. Without those two spaces, a line at column 0 starts a finding, and
// an indented line is a cause of the finding before it, which io.print indents.
function refusalFindings(ran) {
  const findings = [];
  let error = false;
  for (const raw of `${ran.stdout || ''}\n${ran.stderr || ''}`.split('\n')) {
    const line = error && raw.startsWith('  ') ? raw.slice(2) : raw;
    if (!line.trim() || QORY_TITLE.test(line.trim())) continue;
    if (/^\s/.test(line) && findings.length) findings[findings.length - 1] += `\n${line.trim()}`;
    else findings.push(line.trim());
    if (raw.startsWith('✗ ')) error = true;
  }
  return findings;
}

// pull runs `<qory> artifact pull <type>`, with --version <number> when number is set, and
// returns the folder that it prints last. A pull that fails exits 3, with the fix to run verb
// again.
function pull(io, type, number, verb = 'verify') {
  const args = ['artifact', 'pull', type, ...(number === null ? [] : ['--version', `${number}`])];
  const ran = qory(io, args, QORY_READ_MS);
  let why = `exited with ${ran.status}`;
  if (ran.late) why = 'had no time left, because the calls of one hook share a budget';
  else if (ran.error) {
    why = ran.error.code === 'ETIMEDOUT' ? 'did not finish in time' : 'could not start';
  }
  if (ran.late || ran.error || ran.status !== 0) {
    throw new Missing(`Run \`qory ${args.join(' ')}\`, then ${verb} again.\nThe pull ${why}.`);
  }
  const dir = (ran.stdout || '').trim().split('\n').at(-1).trim();
  if (!path.isAbsolute(dir)) {
    throw new Missing(`Run \`qory ${args.join(' ')}\`, then ${verb} again.\nThe pull printed no ` +
      'folder.');
  }
  return dir;
}

// fill sets entry.sha256 of each listed file of data, a version of def, from the working folder
// of io, and returns { files, problems }: files as filesOf returns them, and problems as hashes
// does. verb is `lock` or `step end`, as a line shows it, and again the step of a line that
// runs it again.
function fill(io, def, data, verb, again) {
  const files = filesOf(io, def, data, verb);
  if (!files) return { files, problems: [] };
  const { found, problems } = hashes(workingFolder(io, def, verb), files, {
    missing: (file) => `Write ${briefPath(file)}${verb === 'lock' ? ' before you lock it'
      : `, then ${again}`}.\nThe working folder has no file ${shownPath(file)}.`,
    unreadable: (file) => `Make ${briefPath(file)} readable, then ${again}.\n` +
      `${shownPath(file)} cannot be read.`,
  });
  for (const [file, hash] of found) file.entry.sha256 = hash;
  return { files, problems };
}

// lockFile fills the SHA-256 of each listed file of draft, a draft of def, checks it and
// pushes it.
function lockFile(io, def, draft) {
  const root = folderOf(io, draft);
  if (fs.lstatSync(draft).isSymbolicLink()) {
    throw new Missing(`Name the file itself, not a link to it.\n${draft} is a link.`);
  }
  const data = parseJson(readFile(draft, def.main), def.main);
  const { files, problems } = fill(io, def, data, 'lock', 'lock again');
  if (!files) {
    // The check of the type has the finding on the form of the list.
    const checked = checkFiles('check', root, def, [draft], io.home, io.plugin, root, null,
      { env: io.env });
    const findings = checked.findings.length ? checked.findings
      : [`Write ${def.main} with its list of locked files.`];
    io.print(findings, `Locked nothing: ${def.main} has no list of locked files.`);
    return 0;
  }
  if (problems.length) {
    printFindings(io, problems, 'lock again',
      `Locked nothing: ${plural(problems.length, 'finding')} on the listed files.`);
    return 0;
  }
  // fill first: what record derives, such as a step manifest, reads the filled members.
  const filled = typeof def.lock.fill === 'function' ? def.lock.fill(data, root, io) : null;
  if (Array.isArray(filled) && filled.length) {
    printFindings(io, filled, 'lock again',
      `Locked nothing: ${plural(filled.length, 'finding')} on the draft.`);
    return 0;
  }
  if (typeof def.lock.record === 'function') def.lock.record(data, root, io);
  // The filled draft stays in <file> by design, also when a later check refuses it: the check
  // below reads it from disk, and the end check reads the draft that lock filled and pushed.
  writeJson(draft, data);
  const checked = checkFiles('check', root, def, [draft], io.home, io.plugin, root, null,
    { workingFolder: path.resolve(io.cwd), inputs: io.inputs, env: io.env });
  if (checked.findings.length) {
    io.print(checked.findings, `Locked nothing: ${checked.last}`);
    return 0;
  }
  const gated = typeof def.lock.gate === 'function' ? def.lock.gate(data, root, io) : [];
  if (gated.length) {
    printFindings(io, gated, 'lock again',
      `Locked nothing: ${plural(gated.length, 'finding')} on the draft.`);
    return 0;
  }
  // The push makes a newer lock: the cache goes before it, so that no read during the push
  // keeps the old lock, and after it, so that the next read pulls the new one.
  forget(io, 'lock');
  const ran = qory(io, ['artifact', 'push', def.type, draft], QORY_TIME);
  forget(io, 'lock');
  // A refused push prints the lines of qory, which the session acts on; a qory that could not
  // start gave no result.
  if (ran.error || ran.status !== 0) {
    const why = ran.error ? 'could not start' : `exited with ${ran.status}`;
    io.print(refusalFindings(ran), `Locked nothing: qory artifact push ${def.type} ${why}.`);
    return ran.error ? 1 : 0;
  }
  const pushed = outputLines(ran).at(-1) || 'no output';
  io.print([], `Locked ${plural(files.length, 'file')} in ${def.type}: ${pushed}`);
  return 0;
}

// counted returns the version of def that lock --verify reads from the index of context:
// the newest version that counts, as counts of Context returns them, or version number when
// it is set. It returns null when no version counts. The run API (docs/contract/run-api.md of
// Qory Apiary, "GET artifacts") sets `cancelled` to true on each version that a cancelled run
// wrote. A number that index.json does not list, that a cancelled run wrote, or that is older
// than the newest version that counts exits 3: an older lock is a lock that a newer one
// replaced, so the newer one is approved first, unless the newest version replaces it with
// no approval of its own (replaces): then counted returns the newest version. readLock
// refuses, with approvedOnly, a number that is not the version that approved_version of the
// lock is set to, or replaced by it. A withdrawn lock exits 3 with the line for a member,
// with or without number: a lock protects approved checks, so a withdrawal never reads as no
// lock, and an agent that withdraws it verifies nothing. io reads what replaces needs.
function counted(context, def, number, io = null) {
  notWithdrawn(context, def);
  const artifact = context.index.artifacts.find((one) => one.type === def.type &&
    (one.name || 'main') === 'main');
  const versions = artifact ? artifact.versions : [];
  const live = context.counts(def.type);
  const newest = live.length ? live.reduce((a, b) => (b.number > a.number ? b : a)) : null;
  if (number === null) return newest;
  const chosen = versions.find((one) => one.number === number);
  // --version is the approved version; the line never sends the verify to a version that is
  // not approved.
  const instead = `Pass --version the approved ${def.type} version.`;
  if (!chosen) {
    throw new Missing(instead, [`index.json lists no version ${number}.`]);
  }
  if (chosen.cancelled === true) {
    throw new Missing(instead, [`A cancelled run wrote version ${number}, so it counts for ` +
      'nothing.']);
  }
  if (chosen.number < newest.number) {
    if (replaces(io, context, def, chosen, newest)) return newest;
    throw new Missing(`Pass --version ${newest.number} once ${def.type} version ` +
      `${newest.number} is approved.\nVersion ${number} is older.`);
  }
  return chosen;
}

// notWithdrawn exits 3, with the line for a member, when the index of context lists def as
// withdrawn.
function notWithdrawn(context, def) {
  if (context.withdrawn(def.type)) {
    throw new Missing(`Report to a member: ${def.type} was withdrawn, so the locked checks ` +
      'cannot be verified.');
  }
}

// replaces reports whether newer, an entry of index.json of def in context, replaces older, an
// earlier entry, with no approval of its own, as lock.relocks of the type reports it with io,
// such as a lock that a run made again of the same version of what it locks. A type with no
// lock.relocks, or a call with no io, replaces nothing.
function replaces(io, context, def, older, newer) {
  return Boolean(io) && typeof def.lock.relocks === 'function' &&
    def.lock.relocks(io, context, older, newer) === true;
}

// approvedOnly throws Missing, as counted does, when number is not the version that
// approved_version of the main artifact of def.type is set to, or one that replaces it
// (replaces), or when that is none.
function approvedOnly(context, def, number, io = null) {
  const artifact = context.index.artifacts.find((one) => one.type === def.type &&
    (one.name || 'main') === 'main');
  const approved = artifact && artifact.approved_version !== null
    ? artifact.versions.find((one) => one.id === artifact.approved_version) : null;
  const instead = `Pass --version the approved ${def.type} version.`;
  if (!approved || approved.cancelled === true || approved.withdrawn === true) {
    throw new Missing(instead, [`${def.type} has no approved version.`]);
  }
  const version = artifact.versions.find((one) => one.number === number);
  if (approved.number !== number && !(version && version.cancelled !== true &&
    replaces(io, context, def, approved, version))) {
    throw new Missing(instead, [`Version ${approved.number} is the approved one, not ${number}.`]);
  }
}

// indexed returns the SHA-256 that version, an entry of index.json, lists for file, or null.
function indexed(version, file) {
  const listed = Array.isArray(version.files) ? version.files.find((one) => isObject(one) &&
    one.filename === file) : null;
  return listed && typeof listed.sha256 === 'string' ? listed.sha256.toLowerCase() : null;
}

// repulled returns the entry of version chosen, of id, in the index.json of the second pull
// of verifyLock: the same version, which no cancelled run wrote, and no newer version that
// counts. Any other index exits 3, because the version changed between the two pulls.
function repulled(context, def, chosen, id, io = null) {
  const changed = () => new Missing(`Verify the lock again: ${def.type} version ${chosen} ` +
    'changed in index.json during the pull.');
  if (!context.index) throw changed();
  let version;
  try {
    version = counted(context, def, chosen, io);
  } catch (error) {
    if (error instanceof Missing) throw changed();
    throw error;
  }
  if (version.id !== id) throw changed();
  return version;
}

// sha256Of returns the SHA-256 of bytes in lower-case hexadecimal digits.
const sha256Of = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

// gate exits 3, as readLock does, when number is no version of def that counts and is
// approved, as the index.json of a pull in a run, or of the artifact folder outside a run,
// lists it.
function gate(io, def, number, verb) {
  const context = indexOf(io, def, verb);
  counted(context, def, number, io);
  approvedOnly(context, def, number, io);
}

// indexOf returns the Context of the index.json of a pull of def in a run, or of the artifact
// folder outside a run, as runId of lib/run-id.cjs reads the run. A failed pull, and a folder
// with no index.json, exit 3 with the fix to run verb again.
function indexOf(io, def, verb) {
  const store = runId(io, verbName(verb)) ? pull(io, def.type, null, verb)
    : artifactFolder(io);
  const context = new Context(store, 'check', io.home);
  if (!context.index) {
    throw new Missing(`Run \`qory artifact pull\`, then ${verb} again.\n${store} has no ` +
      'index.json.');
  }
  return context;
}

// sourceGate exits 3, with the line for a member, when the index.json that indexOf reads lists
// def as withdrawn, or lists chosen, the version that qory ran, as no version, as a version
// that a cancelled run wrote, or as a withdrawal: the rules of counted on a version. It skips
// the rule of counted on an older version, because qory picks the version by the pin rule.
function sourceGate(io, def, chosen, verb) {
  const context = indexOf(io, def, verb);
  notWithdrawn(context, def);
  const artifact = context.index.artifacts.find((one) => one.type === def.type &&
    (one.name || 'main') === 'main');
  const version = artifact ? artifact.versions.find((one) => one.number === chosen) : null;
  const what = `${def.type} version ${chosen}`;
  if (!version) {
    throw new Missing(`Report to a member: qory ran ${what}, and index.json lists no such ` +
      'version.');
  }
  if (version.cancelled === true) {
    throw new Missing(`Report to a member: qory ran ${what}, which a cancelled run wrote.`,
      ['A version that a cancelled run wrote counts for nothing, so its checks cannot be ' +
        'verified.']);
  }
  if (version.withdrawn === true) {
    throw new Missing(`Report to a member: qory ran ${what}, which is a withdrawal.`,
      ['A withdrawal has no locked files, so no check can be verified against it.']);
  }
}

// readPinned reads, for verb, version source.version of def, which qory ran before the
// session, as source(io, verb) of the type returns it: from the artifact folder, or from a pull
// of that version when the folder lacks its main file or has other bytes there. The bytes of
// that file must have source.sha256: they are the bytes that it parses. number, the version
// that the call was given, or null, passes the gates of readLock first and must be
// source.version. With no number, sourceGate checks source.version. It returns what readLock
// returns. A fault exits 3: a call again reads the same version, so each line but that of a
// failed pull sends the session to a member.
function readPinned(io, def, number, verb, source) {
  const chosen = source.version;
  const what = `${def.type} version ${chosen}`;
  if (number === null) {
    sourceGate(io, def, chosen, verb);
  } else {
    gate(io, def, number, verb);
    if (number !== chosen) {
      throw new Missing(`Report to a member: qory ran ${what}, and ` +
        `${verbName(verb)} was given version ${number}.`,
      [`The results of the session are of version ${chosen}, so version ${number} cannot be ` +
        'checked against them.']);
    }
  }
  const at = (store) => fileBytes(store, path.join(def.type, 'main', `v${chosen}`, def.main),
    MAX_PINNED);
  let store = artifactFolder(io);
  let bytes = at(store);
  if (!bytes || sha256Of(bytes) !== source.sha256) {
    store = pull(io, def.type, chosen, verb);
    bytes = at(store);
  }
  if (!bytes) {
    throw new Missing(`Report to a member: the pull of ${what} has no ${def.main}.`,
      [`qory ran ${what}, and the pull has no regular file ${def.main} of at most ` +
      `${MAX_PINNED / 1024 / 1024} MiB.`]);
  }
  const sha256 = sha256Of(bytes);
  if (sha256 !== source.sha256) {
    throw new Missing(`Report to a member: ${what} differs from the version that qory ran.`,
      [`The pulled ${def.main} has the SHA-256 ${sha256.slice(0, 12)}, and qory ran one with ` +
      `${source.sha256.slice(0, 12)}.`]);
  }
  const data = parseJson(bytes.toString('utf8'), def.main);
  if (unfit(def, data)) throw refuses(def, what);
  const files = filesOf(io, def, data, 'lock --verify');
  // A type with counts never reaches this: counts refuses such a version first.
  if (!files || !files.length || !files.every((one) => HASH.test(one.entry.sha256 || ''))) {
    throw new Missing(`Report to a member: ${what} lists a file with no SHA-256.`);
  }
  return { version: { number: chosen }, what, number: chosen, data, files, store };
}

// unfit reports whether data, a stored version of def, does not count, as def.lock.counts
// reports it. A read with no number then returns no lock; lock --verify, and a read of a
// version that the call or qory names, throw refuses(def, what), so that no verify and no verb of
// Verify takes such a version for a valid lock.
const unfit = (def, data) => typeof def.lock.counts === 'function' && !def.lock.counts(data);

// refuses returns the Missing for what, a stored version of def that does not count. verifyLock
// prints it as a finding and exits 1; any other verb exits 3 with it.
function refuses(def, what) {
  const error = new Missing(`Write the ${def.type} again: the stored ${what} counts as no ` +
    'lock.', [`The stored ${what} does not pass the schema of its type.`]);
  error.unfit = true;
  return error;
}

// verbName returns the command of verb in a line: lock --verify for verify, else verb.
const verbName = (verb) => (verb === 'verify' ? 'lock --verify' : verb);

// readLock reads the version of def that counts, or version number, for verb, a word of the
// lines, such as `verify` or `run the locked checks`. In a run, as runId of lib/run-id.cjs
// reads it from the harness home, never from QORY_RUN_ID, it pulls index.json and that
// version first, so a store that an agent changed before the call counts for nothing; with no
// number and no fresh, it reads the cache of the run instead, which a process that an agent
// starts can write, so a verb whose result binds the build sets fresh. The agent can still
// change the store during the call, so a check that reads it warns early; the verify of a
// later run on another machine, as Verify runs it, is the one that binds.
// It returns { version: null } when no version counts, and { version: null, unfit: true }
// when the newest one does not count for its type (unfit), which lock --verify refuses. The
// cache of a run keeps no such mark: a read with fresh, as run locked reads, has it;
// { what, differs: true } when the stored lock file differs from index.json; else
// { what, number, data, files, store }, with
// data the parsed lock, files its listed files, each with a SHA-256, and store the folder it
// was read from. Any other fault exits 3.
// checks.cjs lock --verify and the locked checks of another module read the lock with it.
// With pinned set, and source of the type returning a version, it reads that version instead
// (readPinned); else, and outside a type with source, it reads as above. In a run, with no
// number, it reads through the cache of the run, as cachedLock reads it; with fresh set, it
// pulls and writes what it read to the cache.
function readLock(io, def, number, verb = 'verify', { pinned = false, fresh = false } = {}) {
  const source = pinned && typeof def.lock.source === 'function' ? def.lock.source(io, verb)
    : null;
  if (source) return readPinned(io, def, number, verb, source);
  const run = runId(io, verbName(verb));
  if (!run || number !== null) return readStore(io, def, number, verb, Boolean(run));
  return cachedLock(io, def, verb, fresh);
}

// cachedLock returns the lock that counts of def in a run, as readStore reads it in a run,
// through lockCache.cached in the cache of the run, as lockCache.scopeOf finds it: the entry
// lock/<type> keeps a lock with no version, and the version, number, data and store of one
// that matches index.json, and the files are read from data again on each read. fresh pulls
// first, as cached reads it. With no cache, it reads alone.
function cachedLock(io, def, verb, fresh) {
  const read = () => readStore(io, def, null, verb, true);
  const scope = lockCache.scopeOf(io, verbName(verb));
  if (!scope) return read();
  const keep = (lock) => {
    if (lock.differs) return undefined;
    if (!lock.version) return { version: null };
    const { version, what, number, data, store } = lock;
    return { version, what, number, data, store };
  };
  const load = (kept) => (kept.version ? { ...kept,
    files: filesOf(io, def, kept.data, 'lock --verify') } : { version: null });
  return lockCache.cached(scope, `lock/${def.type}`, read, { fresh, keep, load });
}

// forget invalidates the cache of the lock in the working folder io.cwd, when its folder
// exists, as lockCache does it, in a run, as runId reads it for verb. A call that cannot tell
// the run invalidates too.
// shortcut: it reaches the cache of the guard only when io.cwd is the working folder of the
// session; replace it when the run names the folder of its cache.
function forget(io, verb) {
  let run = true;
  try {
    run = Boolean(runId(io, verbName(verb)));
  } catch {
    // A broken inputs.json: the verb reports it; the cache goes all the same.
  }
  if (!run) return;
  try {
    const root = fs.realpathSync(io.cwd);
    if (fs.existsSync(lockCache.filesOf(root).dir)) lockCache.invalidate(root);
  } catch {
    // A working folder that cannot be read keeps no cache.
  }
}

// cached returns what read returns, through the entry name of the cache of the run, as
// lockCache.scopeOf finds it for verb and lockCache.cached reads it with keep and load; with no
// cache, read alone. A type reads with it what it reads from pulls that only a push changes.
function cached(io, name, read, verb, { keep, load } = {}) {
  const scope = lockCache.scopeOf(io, verbName(verb));
  if (!scope) return read();
  return lockCache.cached(scope, name, read, { keep, load });
}

// readStore reads the lock as readLock does, with no source: in a run, as inRun reports, from
// pulls.
function readStore(io, def, number, verb, inRun) {
  let store = inRun ? pull(io, def.type, null, verb) : artifactFolder(io);
  let context = new Context(store, 'check', io.home);
  if (!context.index) {
    throw new Missing(`Run \`qory artifact pull\`, then ${verb} again.\n${store} has no ` +
      'index.json.');
  }
  let version = counted(context, def, number, io);
  if (!version) return { version: null };
  if (number !== null) approvedOnly(context, def, number, io);
  const { number: chosen, id } = version;
  if (inRun) {
    store = pull(io, def.type, chosen, verb);
    context = new Context(store, 'check', io.home);
    version = repulled(context, def, chosen, id, io);
  }
  const what = `${def.type} version ${chosen}`;
  const file = path.join(store, def.type, 'main', `v${chosen}`, def.main);
  if (!fs.existsSync(file) || fs.lstatSync(file).isSymbolicLink()) {
    throw new Missing(`Run \`qory artifact pull ${def.type} --version ${chosen}\`, then ` +
      `${verb} again.\nThe store lacks version ${chosen}.`);
  }
  const bytes = fs.readFileSync(file);
  const listed = indexed(version, def.main);
  if (listed === null && inRun) {
    throw new Missing(`Pull ${what} again: index.json has no SHA-256 of its ${def.main}.`);
  }
  if (listed !== null && crypto.createHash('sha256').update(bytes).digest('hex') !== listed) {
    return { version, what, differs: true };
  }
  const data = parseJson(bytes.toString('utf8'), def.main);
  if (unfit(def, data)) {
    if (number === null && verb !== 'verify') return { version: null, unfit: true };
    throw refuses(def, what);
  }
  const files = filesOf(io, def, data, 'lock --verify');
  // A type with counts never reaches this: counts refuses such a version first.
  if (!files || !files.length || !files.every((one) => HASH.test(one.entry.sha256 || ''))) {
    throw new Missing(`Pull ${what} again: the stored lock lists a file with no SHA-256.`);
  }
  return { version, what, number: chosen, data, files, store };
}

// verifyLock verifies the listed files of the version of def that counts, or of version
// number, as readLock reads it.
function verifyLock(io, def, number) {
  // A version that the call names is no entry of the cache, and the pull of index.json can
  // show a newer lock that counts, so the cache goes.
  if (number !== null) forget(io, 'verify');
  let lock;
  try {
    lock = readLock(io, def, number, 'verify', { pinned: true, fresh: true });
  } catch (error) {
    if (!(error instanceof Missing) || error.unfit !== true) throw error;
    io.print([[error.message, ...error.more].join('\n')],
      `Verified nothing: the stored ${def.type} counts as no lock.`);
    return 1;
  }
  if (!lock.version) {
    io.print([], `Verified nothing: index.json lists no ${def.type} version that counts.`);
    return 0;
  }
  const { what, files } = lock;
  if (lock.differs) {
    io.print([`Pull ${what} again: the stored ${def.main} differs from index.json.`],
      `Verified nothing: the stored ${what} is not the version in index.json.`);
    return 1;
  }
  // The findings on the listed files come first: a changed file is the cause to fix first.
  const changed = changedFiles(io, def, lock, 'verify again');
  const recorded = typeof def.lock.verify === 'function'
    ? def.lock.verify(lock.data, lock.store, io) : [];
  const problems = [...changed, ...recorded];
  printFindings(io, problems, 'verify again', `Verified ${what}: ` +
    `${plural(files.length, 'locked file')}, ${plural(problems.length, 'finding')}.`);
  return problems.length ? 1 : 0;
}

// changedFiles returns the finding of each listed file of lock, as readLock returns it, that
// the working folder lacks, that cannot be read, or whose bytes differ from the lock. again
// is the step that runs the check again, such as `verify again`, and verb the command that
// a line about the working folder names, such as `run locked` of another module.
function changedFiles(io, def, lock, again, verb = 'lock --verify') {
  const { what, files } = lock;
  const { found, problems } = hashes(workingFolder(io, def, verb), files, {
    missing: (file) => `Restore ${briefPath(file)}.\n${what} locks ${shownPath(file)}, and it ` +
      'is missing.',
    unreadable: (file) => `Make ${briefPath(file)} readable, then ${again}.\n` +
      `${shownPath(file)} cannot be read.`,
  });
  for (const [one, hash] of found) {
    if (hash !== one.entry.sha256) {
      problems.push(`Restore ${briefPath(one)}.\nThe bytes of ${shownPath(one)} differ from ` +
        `${what}.`);
    }
  }
  return problems;
}

module.exports = {
  verbs: {
    lock: {
      usage: ['lock <file> [--inputs <file>]', 'lock --verify [--version <N>]'],
      args(io, what, rest) {
        if (what === '--verify') {
          if (!rest.length || (rest.length === 2 && rest[0] === '--version' &&
            VERSION.test(rest[1]))) return null;
          return 'Give lock --verify no argument, or --version <N> with a version from 1.';
        }
        if (!what || what.startsWith('-') || rest.length) {
          return 'Give lock one file, the draft of the lock, or --verify.';
        }
        const def = lockType(io);
        if (path.basename(what) !== def.main) {
          return `Give lock the file ${def.main}.\n${path.basename(what)} is another file.`;
        }
        return null;
      },
      run(io, what, rest) {
        const def = lockType(io);
        if (what === '--verify') {
          return verifyLock(io, def, rest.length ? Number(rest[1]) : null);
        }
        return lockFile(io, def, what);
      },
    },
  },
  workingFolder,
  // The reader of the lock that another module uses, such as for its locked checks.
  lockReader: { lockType, readLock, changedFiles, printFindings, pull, workingFolder, fill,
    place, fileBytes, hashes, cached },
};
