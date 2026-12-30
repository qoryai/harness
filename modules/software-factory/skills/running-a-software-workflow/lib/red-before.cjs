// The tests that were red before the fix, in a session of fix-failed-checks, for a check with a
// CI log. run targeted takes the files whose tests the log names as failed, each as --failed
// <path>, and compares each other failed or skipped test with the session's first call of the
// same command: one that failed, or was skipped, there too does not make the call red. The first
// call compares with nothing, so in it only a test that the log names counts.
//
// The script writes the tests of that call to its record, as first_call: a session cannot give
// them. Only a call on the start commit of the session, by the inputs.json of the harness home,
// with no changed file, writes them, so a call after a change is no first call, and an agent
// cannot replace one. The deny rules of .reports/**/*.json keep an agent from the record.
//
// Never excused: a test whose file or full name is in a log, whatever --failed has, one in a
// file of --failed or of the acceptance lock, and with a tool whose result file has no file of a
// test, one of which a word is in a locked file. So is a failed test that has the file and the
// name of one that passed in the first call, as nothing tells the two apart, and each test of a
// call in which as many tests failed as in the first call, with another exit status. With fewer,
// another status is normal, as some tools exit with the number of failed tests. A call with no
// result of its tests, such as after a crash, a stop at the time limit or with no memory left,
// excuses nothing and is no first call. A stop of a run of one file alone, after a run of all
// with its result, changes nothing of that.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { FOLDER } = require('../verbs/logs.cjs');

// testId returns the SHA-256 of the file and the key of test, as a record has it: a test name
// can hold a secret value.
const testId = (test) => crypto.createHash('sha256')
  .update(JSON.stringify([test.file, test.key])).digest('hex');

// taker returns a function that reports whether ids has the testId of a test, each entry of ids
// for one test.
function taker(ids) {
  const left = [...ids];
  return (test) => {
    const at = left.indexOf(testId(test));
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  };
}

module.exports = (lib) => {
  // logsOf returns the text of each log that checks.cjs logs wrote, without the colour codes,
  // of which logs took the escape character.
  function logsOf(io) {
    const folder = path.join(lib.artifactFolder(io), FOLDER);
    try {
      return fs.readdirSync(folder).filter((name) => name.endsWith('.log'))
        .map((name) => fs.readFileSync(path.join(folder, name), 'utf8').replace(/\[[\d;]*m/g, ''));
    } catch {
      return [];
    }
  }

  // names reports whether text has word, a path or a test name, not as a part of a longer one.
  function names(text, word) {
    const same = word.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
    return new RegExp(`(?<![\\p{L}\\p{N}_.-])${same}(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}_])`, 'u')
      .test(text);
  }

  // lockedIn returns { path, text } of each locked file of the checkout at top.
  function lockedIn(io, top) {
    const { lockType, readLock } = lib.lockReader;
    const lock = readLock(io, lockType(io), null, 'run targeted', { fresh: true });
    if (lock.differs) {
      throw new lib.Missing(`Pull ${lock.what} again, then run targeted again.\nThe stored lock ` +
        'differs from index.json.');
    }
    return (lock.files || []).filter((one) => !one.folder).map((one) => {
      const file = path.join(top, one.path);
      return { path: path.normalize(one.path),
        text: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '' };
    });
  }

  // redBefore returns { known, judged, rows } for a call of run targeted in the checkout at top,
  // whose record starts with base, or null when the rule does not apply: with no path in failed,
  // with no log, or on another commit with no first call. commit is the start commit of the
  // session for top.
  // known(command) returns a function that returns a new function, which reports whether a failed
  // test failed in the first call of command too, or when this call is the first, whether it can
  // be such a test, else undefined. judged(one,
  // command) returns one, the result of runner.targeted, without its old tests, with before,
  // { failed, skipped }, the lists of them, and rows has what the record of a first call keeps.
  function redBefore(io, { failed, top, base, commit }) {
    if (!failed.length || !commit) return null;
    const logs = logsOf(io);
    if (!logs.length) return null;
    const same = (one) => ['verb', 'kind', 'run_id', 'session', 'top'].every((name) =>
      one[name] === base[name]) && one.clean === true && one.commit === commit;
    const firsts = lib.readRecords(lib.artifactFolder(io)).filter(same)
      .flatMap((one) => (Array.isArray(one.first_call) ? one.first_call : []));
    const firstOf = (command) => firsts.find((one) => one.command === command);
    const rows = [];
    let locked;
    // namedFor returns the paths of --failed of this call and of first, the first call or none.
    const namedFor = (first) => [...new Set([...failed, ...(first ? first.named : [])]
      .map((one) => path.normalize(one)))];
    const free = (named, test) => {
      locked ??= lockedIn(io, top);
      const name = test.key.split('\n').pop();
      const words = name.split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
      if (words.length && logs.some((text) => names(text, name))) return false;
      if (test.file !== null) {
        return !named.includes(test.file) && !logs.some((text) => names(text, test.file)) &&
          !locked.some((one) => one.path === test.file);
      }
      return words.length > 0 &&
        !locked.some((one) => words.some((word) => one.text.includes(word)));
    };
    const known = (command) => {
      const first = firstOf(command);
      if (!first) return same(base) ? () => (test) => free(namedFor(), test) : undefined;
      return () => {
        const has = taker(first.failed);
        return (test) => free(namedFor(first), test) && has(test);
      };
    };
    function judged(one, command) {
      const old = firstOf(command);
      if (!one.left || one.result.timedOut || one.result.oomKilled || (!old && !same(base))) {
        return one;
      }
      const { failures, unrun, passed } = one.left();
      const good = old ? null : new Set(passed.map(testId));
      const first = old || { command, named: namedFor(), exit: one.result.exit,
        count: one.counts.failed, failed: failures.map(testId).filter((id) => !good.has(id)),
        skipped: [...one.skips, ...unrun].map(testId) };
      if (!old) rows.push(first);
      const was = (name) => {
        const has = taker(first[name]);
        return (test) => free(namedFor(first), test) && has(test);
      };
      const skippedToo = was('skipped');
      const skipped = one.skips.filter(skippedToo);
      const skips = one.skips.filter((test) => !skipped.includes(test));
      // A failure that keeps another test of its file from running counts as a new one.
      const lost = unrun.filter((test) => !skippedToo(test)).map((test) => test.file);
      const failedToo = was('failed');
      const failed = failures.filter((test) => !lost.includes(test.file) && failedToo(test));
      const before = { failed, skipped };
      const all = failed.length > 0 && failed.length === failures.length;
      const clear = all && (one.result.exit === first.exit || one.counts.failed < first.count);
      const ended = [`Find why the targeted command exited ${one.result.exit}, then run it again.`,
        `The first call exited ${first.exit}.`];
      const state = clear ? 'green' : one.state;
      return { ...one, skips, before, state: state === 'green' && skipped.length &&
        skipped.length === one.counts.tests ? 'none' : state,
      ...(all ? { findings: clear ? [] : [ended], reasons: clear ? [] : ended, unknown: false }
        : {}) };
    }
    return { known, judged, rows };
  }

  return { redBefore, testId };
};
