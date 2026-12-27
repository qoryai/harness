// The cache of the reads that pull the lock that counts, of what a type reads from such pulls,
// and of `qory work-item show`, for the tool guard and the verbs of checks.cjs of one run in one
// working folder. Each of these reads asks qory's server, so a read in the cache saves those
// calls for CACHE_MS. A verb that changes what an entry keeps removes it, as invalidate and
// drop do.
//
// The files lie in <root>/.qory/build/lock-cache/, where root is the working folder, and
// tool-guard.cjs keeps every agent call from writing there:
// - cache.json: { key, entries }, with key the run, and each entry { at, value } by its name;
// - holds/<name>.json: { session, agent, at }, one file for each session and agent, which the
//   guard writes for a call that may push, until the step of that agent ends; while any of
//   them is younger than CACHE_MS, each read pulls, and no read writes the cache;
// - gen: a random text that each change of the lock, the hold and the cache sets anew, so
//   that a read that pulled before a push writes nothing after it.
// A read writes its entry under the lock of cache.json, as withLock of base.cjs takes it, only
// when gen is the text that it found before its pull and no hold counts. invalidate sets gen
// first and removes cache.json under the same lock, so that no read writes an old lock after it.
//
// shortcut: the guard, what a type reads from pulls, and the reads of the work item of fixes,
// of the checks of a type and of step begin, but for the notes, take what cache.json keeps, which
// a process that an agent starts can write, as the guard denies only the agent's own writes
// there; a verb whose result binds the build, end's verdict lookup and the notes of step begin
// read past it. Replace it when the cache lies where only the harness can write.
// A later stage returns the work item before the run starts, and an entry counts only for its
// run, so none hides the newest return.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { isObject, withLock } = require('./base.cjs');
const { runId } = require('./run-id.cjs');

// The folder of the files, below the working folder.
const FOLDER = path.join('.qory', 'build', 'lock-cache');
// The most time in ms that a read takes an entry from the cache before it pulls again. Each
// push of the run sets the cache anew, as invalidate does; a change from outside the run, such
// as a member's withdrawal of the lock, reaches the reads within this time.
const CACHE_MS = 5 * 60 * 1000;
// The most time in ms that a call waits for the lock of cache.json.
const WAIT_MS = 2000;

// filesOf returns the files of the cache below root, the working folder.
function filesOf(root) {
  const dir = path.join(root, FOLDER);
  return { dir, cache: path.join(dir, 'cache.json'), holds: path.join(dir, 'holds'),
    gen: path.join(dir, 'gen') };
}

// holdOf returns the hold file of owner, { session, agent }, below files: its name is a hash of
// both, so that any text of them makes a plain name.
function holdOf(files, owner) {
  const name = crypto.createHash('sha256').update(JSON.stringify([owner.session, owner.agent]))
    .digest('hex').slice(0, 32);
  return path.join(files.holds, `${name}.json`);
}

// text returns the text of file, or null when it cannot be read.
function text(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

// young reports whether at, a time in ms, lies less than CACHE_MS before time.
const young = (at, time) => Number.isFinite(at) && at <= time && time - at < CACHE_MS;

// held reports whether a hold file of files counts at time: one records no time, or one
// younger than CACHE_MS. An older hold is one whose step never ended, as when its agent
// stopped. A folder of holds that exists but cannot be read counts as a hold.
function held(files, time) {
  let names;
  try {
    names = fs.readdirSync(files.holds);
  } catch (error) {
    return error.code !== 'ENOENT';
  }
  return names.some((name) => {
    const hold = text(path.join(files.holds, name));
    if (hold === null) return false;
    try {
      const { at } = JSON.parse(hold);
      return !Number.isFinite(at) || young(at, time);
    } catch {
      return true;
    }
  });
}

// put writes body to file through a file beside it that it then renames.
function put(file, body) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const part = `${file}.${process.pid}`;
  fs.writeFileSync(part, body);
  fs.renameSync(part, file);
}

// locked runs work under the lock of cache.json of files, and returns false when the lock
// cannot be taken.
function locked(files, work) {
  try {
    fs.mkdirSync(files.dir, { recursive: true });
    withLock({ lockWait: WAIT_MS }, files.cache, 'lock-cache', work);
    return true;
  } catch {
    return false;
  }
}

// invalidate sets gen of the cache below root anew, then removes cache.json under its lock,
// and without it when the lock cannot be taken. A folder that cannot be written keeps no cache.
function invalidate(root) {
  const files = filesOf(root);
  try {
    put(files.gen, crypto.randomBytes(16).toString('hex'));
  } catch {
    // A folder that cannot be written has no cache either.
  }
  const remove = () => fs.rmSync(files.cache, { force: true });
  if (!locked(files, remove)) {
    try {
      remove();
    } catch {
      // As above.
    }
  }
}

// cached returns the value of the entry name: from cache.json below root when the key of the
// file is key, the entry is younger than CACHE_MS by the clock now, no hold counts, and fresh
// is not set; else what read returns, after which it writes the entry when keep of that value
// is not undefined, gen is unchanged since before read, and no hold counts. keep returns the
// form of the value to write, as JSON, and load returns the value from that form. With no root
// or key, it only reads. A cache that cannot be read or written counts for nothing.
function cached({ root, key, now = Date.now }, name, read, { fresh = false,
  keep = (value) => value, load = (value) => value } = {}) {
  if (typeof root !== 'string' || root === '' || typeof key !== 'string' || key === '') {
    return read();
  }
  const files = filesOf(root);
  const time = now();
  if (held(files, time)) return read();
  if (!fresh) {
    try {
      const data = JSON.parse(text(files.cache));
      const entry = data.key === key && Object.hasOwn(data.entries, name)
        ? data.entries[name] : null;
      if (entry && young(entry.at, time)) return load(entry.value);
    } catch {
      // No cache, or one that cannot be read: read pulls.
    }
  }
  const before = text(files.gen);
  const value = read();
  const kept = keep(value);
  if (kept === undefined) return value;
  locked(files, () => {
    if (text(files.gen) !== before || held(files, now())) return;
    let entries = {};
    try {
      const data = JSON.parse(text(files.cache));
      if (data.key === key && data.entries !== null && typeof data.entries === 'object') {
        entries = data.entries;
      }
    } catch {
      // A new cache.
    }
    put(files.cache, `${JSON.stringify({ key, entries: { ...entries,
      [name]: { at: time, value: kept } } })}\n`);
  });
  return value;
}

// drop sets gen of the cache below root anew, then removes the entries names from cache.json
// under its lock; a cache whose lock cannot be taken goes whole, as invalidate removes it.
function drop(root, names) {
  const files = filesOf(root);
  try {
    put(files.gen, crypto.randomBytes(16).toString('hex'));
  } catch {
    // A folder that cannot be written has no cache either.
  }
  const removed = locked(files, () => {
    let data;
    try {
      data = JSON.parse(text(files.cache));
    } catch {
      return;
    }
    if (!isObject(data) || !isObject(data.entries)) return;
    for (const name of names) delete data.entries[name];
    put(files.cache, `${JSON.stringify(data)}\n`);
  });
  if (!removed) invalidate(root);
}

// scopeOf returns the cache of io's run, { root, key, now }, for cached: root the real path of
// the working folder io.cwd, key the run, as runId reads it for verb, and now the clock io.now;
// or null outside a run, when the run or the folder cannot be told, and when root has no
// .qory/build, which the guard makes in the working folder of a session at its first cache,
// unless io.session is true, as the guard sets it, whose io.cwd is that folder: a verb in a
// folder below it keeps no cache there.
function scopeOf(io, verb) {
  try {
    const key = runId(io, verb);
    if (!key) return null;
    const root = fs.realpathSync(io.cwd);
    if (io.session !== true &&
      !fs.statSync(path.join(root, path.dirname(FOLDER))).isDirectory()) return null;
    return { root, key, now: io.now };
  } catch {
    return null;
  }
}

// ioOf returns the parts of the io of a verb that scopeOf reads, from context, the Context of
// a check of that verb: its plugin folder and working folder. A context with no working folder
// has no scope.
const ioOf = (context) => ({ plugin: context.plugin, cwd: context.workingFolder });

// The name of the entry of `qory work-item show`.
const WORK_ITEM = 'work-item';

// workItem returns what read returns, { ran, item }, the run of `qory work-item show` and the
// JSON value that it printed, as workItemShow of base.cjs returns them, through the entry
// WORK_ITEM of the cache of io's run, as scopeOf finds it for verb. Only a run that exited 0
// with a JSON object is kept, as its output; outside a run, read alone. A verb that changes the
// work item drops the entry, as forgetWorkItem does.
function workItem(io, verb, read) {
  const scope = scopeOf(io, verb);
  if (!scope) return read();
  const keep = ({ ran, item }) => (!ran.error && ran.status === 0 && isObject(item)
    ? ran.stdout : undefined);
  const load = (stdout) => {
    const item = JSON.parse(stdout);
    if (!isObject(item)) throw new Error('no work item');
    return { ran: { status: 0, signal: null, stdout, stderr: '' }, item };
  };
  return cached(scope, WORK_ITEM, read, { keep, load });
}

// forgetWorkItem drops the entry WORK_ITEM of the cache of io's run, as scopeOf finds it for
// verb, for a verb that changes the work item.
function forgetWorkItem(io, verb) {
  const scope = scopeOf(io, verb);
  if (scope && fs.existsSync(filesOf(scope.root).dir)) drop(scope.root, [WORK_ITEM]);
}

// hold writes the hold file of owner, { session, agent }, below root at the time now, then
// invalidates the cache. The hold of another owner stays.
function hold(root, owner, now = Date.now) {
  put(holdOf(filesOf(root), owner), `${JSON.stringify({ ...owner, at: now() })}\n`);
  invalidate(root);
}

// release removes the hold file of owner below root, when it exists, then invalidates the
// cache. The holds of other owners stay.
function release(root, owner) {
  const file = holdOf(filesOf(root), owner);
  if (!fs.existsSync(file)) return;
  fs.rmSync(file, { force: true });
  invalidate(root);
}

module.exports = { CACHE_MS, FOLDER, filesOf, cached, invalidate, drop, scopeOf, ioOf, workItem,
  forgetWorkItem, hold, release, held };
