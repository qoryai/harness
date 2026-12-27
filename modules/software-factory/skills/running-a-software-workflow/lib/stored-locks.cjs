// The stored versions that the end of the step checks (lib/ledger.cjs) and the end check
// (lib/blocked-criterion.cjs) read: the lock that counts, an older lock by its number, the
// newest verification and the newest build ledger. In a run, each read pulls through qory in
// the same call and holds the file to the SHA-256 that index.json of that pull lists, so
// that a version folder or an index.json that an agent wrote counts for nothing: a folder
// that the index does not list is never read, and one whose file is missing, empty or
// changed is pulled again or exits 3 with its line. No read takes the highest folder name.
// shortcut: outside a run no Qory Apiary answers, so the reads take the artifact folder as
// it is; replace it when a session outside a run can be held to a store.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const LOCK = 'acceptance-lock';
const LOCK_FILE = 'acceptance-lock.json';

module.exports = (lib) => {
  const { isObject, Missing } = lib;

  // live reports whether one, a version of index.json, counts: it has a number, and it is
  // neither a withdrawal nor a version of a cancelled run.
  const live = (one) => isObject(one) && Number.isInteger(one.number) &&
    one.cancelled !== true && one.withdrawn !== true;

  // versionsOf returns the versions that index.json of store lists for the artifact main of
  // type, [] when it lists none. An index.json that cannot be read exits 3.
  function versionsOf(store, type, verb) {
    let index;
    try {
      index = JSON.parse(fs.readFileSync(path.join(store, 'index.json'), 'utf8'));
    } catch {
      index = null;
    }
    if (!isObject(index) || !Array.isArray(index.artifacts)) {
      throw new Missing(`Run \`qory artifact pull\`, then ${verb} again.\n${store} has no ` +
        'index.json that can be read.');
    }
    const artifact = index.artifacts.find((one) => isObject(one) && one.type === type &&
      (one.name || 'main') === 'main');
    return artifact && Array.isArray(artifact.versions) ? artifact.versions.filter(isObject)
      : [];
  }

  // storeOf returns the folder that has version number of type: in a run that of a pull of the
  // version by its number, else the artifact folder. A plain pull fetches one version of a
  // type, so an older one is there only after such a pull.
  const storeOf = (io, type, number, verb) => (lib.runId(io, verb)
    ? lib.lockReader.pull(io, type, number, verb) : lib.artifactFolder(io));

  // fetcher returns the member fetch of a context of verb, with which storedFile of
  // lib/build.cjs gets a version that the store lacks: a function that returns the path of
  // file in version number of type, or null when that version has none, or outside a run. A
  // pull that fails exits 3 with the pull to run. The file is held to no SHA-256, as the
  // others of the store: qory writes a hidden character of a text as <U+XXXX>, so the file of
  // a person's words can differ from index.json.
  const fetcher = (io, verb) => (type, number, file) => {
    const place = path.join(storeOf(io, type, number, verb), type, 'main', `v${number}`, file);
    return fs.existsSync(place) ? place : null;
  };

  // docOf returns { entry, data } of version number of type: entry as index.json lists it,
  // and data its parsed file. In a run it pulls that version by its number first. A version
  // that the index does not list, a file that is missing, a link or no JSON object, and a
  // file whose SHA-256 differs from that of the index, exit 3 with the pull to run.
  function docOf(io, type, file, number, verb) {
    const inRun = Boolean(lib.runId(io, verb));
    const what = `${type} version ${number}`;
    const fix = `Run \`qory artifact pull ${type} --version ${number}\`, then ${verb} again.`;
    const store = storeOf(io, type, number, verb);
    const entry = versionsOf(store, type, verb).find((one) => one.number === number);
    if (!entry) throw new Missing(`${fix}\nindex.json lists no ${what}.`);
    const place = path.join(store, type, 'main', `v${number}`, file);
    let bytes;
    try {
      if (fs.lstatSync(place).isSymbolicLink()) throw new Error('a link');
      bytes = fs.readFileSync(place);
    } catch {
      throw new Missing(`${fix}\nThe store lacks ${what}.`);
    }
    const listed = (Array.isArray(entry.files) ? entry.files : []).find((one) =>
      isObject(one) && one.filename === file);
    const want = listed && typeof listed.sha256 === 'string' ? listed.sha256.toLowerCase()
      : null;
    if (want === null && inRun) {
      throw new Missing(`${fix}\nindex.json has no SHA-256 of ${file} of ${what}.`);
    }
    if (want !== null && want !== crypto.createHash('sha256').update(bytes).digest('hex')) {
      throw new Missing(`${fix}\nThe stored ${file} of ${what} differs from index.json.`);
    }
    let data;
    try {
      data = JSON.parse(bytes.toString('utf8'));
    } catch {
      data = null;
    }
    if (!isObject(data)) throw new Missing(`${fix}\n${file} of ${what} is no JSON object.`);
    return { entry, data };
  }

  // counted returns { number, data, entry, store } of the lock that counts, as readLock of
  // core reads it with a fresh pull: the newest version that index.json lists as live, which
  // is the lock of the session once its push stored one. entry is its entry of index.json
  // and store the folder of the pull. It returns null when no lock counts, and exits 3 when
  // the stored file differs from index.json.
  function counted(io, verb) {
    const { lockType, readLock } = lib.lockReader;
    const def = lockType(io);
    const lock = readLock(io, def, null, verb, { fresh: true });
    if (!lock.version) return null;
    if (lock.differs) {
      throw new Missing(`Run \`qory artifact pull ${LOCK}\`, then ${verb} again.\nThe stored ` +
        `${def.main} of ${lock.what} differs from index.json.`);
    }
    return { number: lock.number, data: lock.data, entry: lock.version, store: lock.store };
  }

  // fits reports whether data, a stored lock, counts for its type, as counts of the type
  // reports it and readLock of core reads it: a lock that the schema of the type refuses
  // counts as no lock, for its checks, its files and its approval.
  function fits(io, data) {
    const def = lib.lockReader.lockType(io);
    return typeof def.lock.counts !== 'function' || def.lock.counts(data) === true;
  }

  // older returns the parsed lock version number, or null when index.json of the pull of
  // lock, of counted, does not list it, or when the stored lock does not count (fits). It is
  // lock itself for its number. A version that cannot be read still exits 3 (docOf).
  function older(io, lock, number, verb) {
    if (number === lock.number) return lock.data;
    if (!versionsOf(lock.store, LOCK, verb).some((one) => one.number === number)) return null;
    const { data } = docOf(io, LOCK, LOCK_FILE, number, verb);
    return fits(io, data) ? data : null;
  }

  // baseline returns { number, data } of the lock that the newest stored verification ran
  // on, or null: the checks of that lock are the ones that Verify ran.
  // It is told from index.json of the pull of lock, of counted, and from two stored files:
  // - the verification is the version of verification/main with the highest `number` that
  //   is live;
  // - the lock is the version of acceptance-lock/main with the highest `number` that is
  //   live, that a run wrote (`writer.kind`), whose `at` is before the `at` of that
  //   verification, and whose file has `criteria.version` equal to `criteria_version` of the
  //   file of the verification.
  // qory runs Verify on the newest live lock of the criteria version that the session reads
  // (pinnedLock of qory, cmd/steplock.go), Verify stores no lock, and both times are the
  // time at which Qory Apiary stored the version, to the second, so that lock is the one
  // Verify ran. A lock of the same second as the verification counts as stored after it.
  // qory also holds the lock to the workflow that pushes it (`writer.workflow`). No type and
  // no verb of the checks names that workflow, so each lock of a run counts here. That
  // opens nothing: qory lets only a session of write-acceptance-checks push a lock.
  // A lock that does not count (fits) is none of these: Verify runs no such lock, so it is
  // never the baseline, and its checks are never compared.
  // With no live verification, or no such lock, it returns null. With later set, it also
  // returns null, with no further pull, when lock itself is stored before the verification:
  // then the run stored no lock since. A verification with no criteria_version, of a work
  // item with no acceptance criteria, ran no lock, so it returns null too. A verification with
  // no time or a criteria_version that is no whole number, and a live lock of a run with no
  // time, exit 3.
  function baseline(io, lock, verb, later = false) {
    const seen = versionsOf(lock.store, 'verification', verb).filter(live)
      .sort((a, b) => a.number - b.number).at(-1);
    if (!seen) return null;
    const at = Date.parse(seen.at);
    if (Number.isNaN(at)) {
      throw new Missing(`Run \`qory artifact pull\`, then ${verb} again.\nindex.json has no ` +
        `time of verification version ${seen.number}.`);
    }
    const ran = versionsOf(lock.store, LOCK, verb)
      .filter((one) => live(one) && isObject(one.writer) && one.writer.kind === 'run');
    const timeless = ran.find((one) => Number.isNaN(Date.parse(one.at)));
    if (timeless) {
      throw new Missing(`Run \`qory artifact pull\`, then ${verb} again.\nindex.json has no ` +
        `time of ${LOCK} version ${timeless.number}.`);
    }
    const before = ran.filter((one) => Date.parse(one.at) < at)
      .sort((a, b) => b.number - a.number);
    if (!before.length || (later && before[0].number === lock.number)) return null;
    const file = 'verification.json';
    const criteria = docOf(io, 'verification', file, seen.number, verb).data.criteria_version;
    if (criteria === undefined) return null;
    if (!Number.isInteger(criteria)) {
      throw new Missing(`Run \`qory artifact pull verification --version ${seen.number}\`, ` +
        `then ${verb} again.\n${file} of verification version ${seen.number} has no whole ` +
        'number criteria_version.');
    }
    for (const one of before) {
      const data = older(io, lock, one.number, verb);
      if (data && isObject(data.criteria) && data.criteria.version === criteria) {
        return { number: one.number, data };
      }
    }
    return null;
  }

  // between returns { at, data } of each live lock that counts (fits) with a number above that
  // of base, of baseline, and below that of lock, of counted, the newest first: at as index.json
  // of the pull of lock lists it, and data its parsed file. Each costs a pull in a run.
  function* between(io, lock, base, verb) {
    const numbers = versionsOf(lock.store, LOCK, verb)
      .filter((one) => live(one) && one.number > base.number && one.number < lock.number)
      .sort((a, b) => b.number - a.number);
    for (const { at, number } of numbers) {
      const data = older(io, lock, number, verb);
      if (data) yield { at, data };
    }
  }

  // lost reports whether the acceptance checks of the work item were lost: index.json lists
  // no live lock, such as when the only lock is of a cancelled run, and the approved criteria
  // version has a live criterion planned as Tests, for which write-acceptance-checks writes a
  // lock ("No check to write" of its skill writes none). Verify runs only a stored lock of the
  // approved criteria (pinnedLock of qory, cmd/steplock.go). A withdrawn acceptance-lock is no
  // loss: the next Build reads no lock of it and stops for a member, so a go-back would
  // repeat. In a run it reads fresh pulls, else the artifact folder; a version that cannot be
  // read exits 3 (docOf).
  // shortcut: a live lock of an older criteria version counts as no loss, because "No
  // criterion changed" of write-acceptance-checks keeps such a lock; replace it when that path
  // locks the approved version.
  function lost(io, verb) {
    const store = lib.runId(io, verb) ? lib.lockReader.pull(io, LOCK, null, verb)
      : lib.artifactFolder(io);
    if (versionsOf(store, LOCK, verb).some(live)) return false;
    const context = new lib.Context(store, 'check', null);
    if (context.withdrawn(LOCK)) return false;
    const number = lib.approvedNumber(context, 'acceptance-criteria');
    if (number === null) return false;
    const { data } = docOf(io, 'acceptance-criteria', 'acceptance-criteria.json', number, verb);
    return Array.isArray(data.criteria) && data.criteria.some((one) => isObject(one) &&
      one.check === 'Tests' && !one.removed);
  }

  // newestDoc returns the parsed file of the newest live version of type, as index.json of
  // a fresh pull of the type in a run, or of the artifact folder outside a run, lists it, or
  // null when it lists none.
  function newestDoc(io, type, file, verb) {
    const store = lib.runId(io, verb) ? lib.lockReader.pull(io, type, null, verb)
      : lib.artifactFolder(io);
    const newest = versionsOf(store, type, verb).filter(live)
      .sort((a, b) => a.number - b.number).at(-1);
    return newest ? docOf(io, type, file, newest.number, verb).data : null;
  }

  return { counted, docOf, fetcher, older, baseline, between, lost, newestDoc, fits };
};
