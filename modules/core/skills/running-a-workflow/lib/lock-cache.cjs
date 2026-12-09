// The cache of the reads that pull the lock that counts, and of what a type reads from such
// pulls, for the tool guard and the verbs of checks.cjs of one run in one working folder. Each
// pull asks qory's server, so a read in the cache saves those calls for CACHE_MS.
//
// The files lie in <root>/.qory/build/lock-cache/, where root is the working folder, and
// tool-guard.cjs keeps every agent call from writing there:
// - cache.json: { key, entries }, with key the run, and each entry { at, value } by its name;
// - hold.json: { session, agent, at }, which the guard writes for a call that may push, until
//   the step of that agent ends; while it is younger than CACHE_MS, each read pulls, and no
//   read writes the cache;
// - gen: a random text that each change of the lock, the hold and the cache sets anew, so
//   that a read that pulled before a push writes nothing after it.
// A read writes its entry under the lock of cache.json, as withLock of base.cjs takes it, only
// when gen is the text that it found before its pull and no hold counts. invalidate sets gen
// first and removes cache.json under the same lock, so that no read writes an old lock after it.
//
// shortcut: the verbs take the lock from cache.json, which a process that an agent starts can
// write, as the guard denies only the agent's own writes there; before, each verb pulled.
// Replace it when the cache lies where only the harness can write.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { withLock } = require('./base.cjs');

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
  return { dir, cache: path.join(dir, 'cache.json'), hold: path.join(dir, 'hold.json'),
    gen: path.join(dir, 'gen') };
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

// held reports whether the hold file of files counts at time: it exists, and it records no
// time, or one younger than CACHE_MS. An older hold is one whose step never ended, as when its
// agent stopped.
function held(files, time) {
  const hold = text(files.hold);
  if (hold === null) return false;
  try {
    const { at } = JSON.parse(hold);
    return !Number.isFinite(at) || young(at, time);
  } catch {
    return true;
  }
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

// hold writes the hold file below root for owner, { session, agent }, at the time now, then
// invalidates the cache.
function hold(root, owner, now = Date.now) {
  const files = filesOf(root);
  put(files.hold, `${JSON.stringify({ ...owner, at: now() })}\n`);
  invalidate(root);
}

// release removes the hold file below root when owner wrote it, then invalidates the cache.
function release(root, owner) {
  const files = filesOf(root);
  let data;
  try {
    data = JSON.parse(text(files.hold));
  } catch {
    return;
  }
  if (data === null || typeof data !== 'object' || data.session !== owner.session ||
    data.agent !== owner.agent) return;
  fs.rmSync(files.hold, { force: true });
  invalidate(root);
}

module.exports = { CACHE_MS, FOLDER, filesOf, cached, invalidate, hold, release, held };
